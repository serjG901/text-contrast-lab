import type { SafeStorage } from "./storage";

export type Language = "ru" | "en";
export type Theme = "light" | "dark";

export interface SystemPreferences {
  readonly theme: Theme;
  readonly languages: readonly string[];
}

export interface PreferencesSnapshot {
  readonly theme: Theme;
  readonly language: Language;

  readonly themeMode: "system" | "manual";
  readonly languageMode: "system" | "manual";

  /**
   * Session-level warning flag.
   * It does not disable preference changes.
   */
  readonly storageFailed: boolean;
}

export type PreferencesListener = (snapshot: PreferencesSnapshot) => void;

export const PREFERENCE_KEYS = {
  theme: "tcl-theme",
  language: "tcl-language",
} as const;

export function resolveSystemLanguage(languages: readonly string[]): Language {
  for (const language of languages) {
    const primary = language.trim().toLowerCase().split(/[-_]/u)[0];

    if (primary === "ru" || primary === "en") {
      return primary;
    }
  }

  return "en";
}

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

function isLanguage(value: unknown): value is Language {
  return value === "ru" || value === "en";
}

export class Preferences {
  private systemTheme: Theme;
  private systemLanguage: Language;

  private themeOverride: Theme | null = null;
  private languageOverride: Language | null = null;

  private storageFailedValue = false;

  private readonly listeners = new Set<PreferencesListener>();

  constructor(
    private readonly storage: SafeStorage,
    system: SystemPreferences,
  ) {
    this.systemTheme = system.theme;
    this.systemLanguage = resolveSystemLanguage(system.languages);

    this.restoreStoredPreferences();
  }

  getSnapshot(): PreferencesSnapshot {
    return {
      theme: this.themeOverride ?? this.systemTheme,

      language: this.languageOverride ?? this.systemLanguage,

      themeMode: this.themeOverride === null ? "system" : "manual",

      languageMode: this.languageOverride === null ? "system" : "manual",

      storageFailed: this.storageFailedValue,
    };
  }

  subscribe(listener: PreferencesListener): () => void {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  toggleTheme(): void {
    const current = this.getSnapshot().theme;
    const next: Theme = current === "dark" ? "light" : "dark";

    /*
     * State changes immediately even if persistence fails.
     */
    this.themeOverride = next === this.systemTheme ? null : next;

    this.persist(PREFERENCE_KEYS.theme, this.themeOverride);

    this.notify();
  }

  toggleLanguage(): void {
    const current = this.getSnapshot().language;
    const next: Language = current === "ru" ? "en" : "ru";

    this.languageOverride = next === this.systemLanguage ? null : next;

    this.persist(PREFERENCE_KEYS.language, this.languageOverride);

    this.notify();
  }

  updateSystem(system: SystemPreferences): void {
    const language = resolveSystemLanguage(system.languages);

    if (this.systemTheme === system.theme && this.systemLanguage === language) {
      return;
    }

    this.systemTheme = system.theme;
    this.systemLanguage = language;

    /*
     * A system change does not erase a manual choice.
     * Returning to system mode happens through an explicit toggle
     * that reaches the current system value.
     */
    this.notify();
  }

  private restoreStoredPreferences(): void {
    const theme = this.storage.read(PREFERENCE_KEYS.theme);

    if (!theme.ok) {
      this.storageFailedValue = true;
    } else if (isTheme(theme.value)) {
      this.themeOverride = theme.value;
    } else if (theme.value !== null) {
      this.persist(PREFERENCE_KEYS.theme, null);
    }

    const language = this.storage.read(PREFERENCE_KEYS.language);

    if (!language.ok) {
      this.storageFailedValue = true;
    } else if (isLanguage(language.value)) {
      this.languageOverride = language.value;
    } else if (language.value !== null) {
      this.persist(PREFERENCE_KEYS.language, null);
    }
  }

  private persist(key: string, value: string | null): void {
    const result =
      value === null
        ? this.storage.remove(key)
        : this.storage.write(key, value);

    if (!result.ok) {
      this.storageFailedValue = true;
    }
  }

  private notify(): void {
    for (const listener of [...this.listeners]) {
      listener(this.getSnapshot());
    }
  }
}
