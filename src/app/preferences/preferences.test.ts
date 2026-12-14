import { describe, expect, it, vi } from "vitest";

import { createSafeStorage } from "./storage";

import type { StoragePort } from "./storage";

import {
  PREFERENCE_KEYS,
  Preferences,
  resolveSystemLanguage,
} from "./preferences";

function fixture(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));

  const port: StoragePort = {
    getItem: (key) => values.get(key) ?? null,

    setItem: (key, value) => {
      values.set(key, value);
    },

    removeItem: (key) => {
      values.delete(key);
    },
  };

  return {
    values,
    storage: createSafeStorage(() => port),
  };
}

describe("system language resolution", () => {
  it("selects the first supported language", () => {
    expect(resolveSystemLanguage(["es-ES", "ru-RU", "en"])).toBe("ru");

    expect(resolveSystemLanguage(["en-US", "ru"])).toBe("en");
  });

  it("uses English when no supported language is present", () => {
    expect(resolveSystemLanguage(["es", "de"])).toBe("en");
    expect(resolveSystemLanguage([])).toBe("en");
  });
});

describe("interface preferences", () => {
  it("uses system values without overrides", () => {
    const { storage } = fixture();

    const preferences = new Preferences(storage, {
      theme: "dark",
      languages: ["ru-RU"],
    });

    expect(preferences.getSnapshot()).toEqual({
      theme: "dark",
      language: "ru",
      themeMode: "system",
      languageMode: "system",
      storageFailed: false,
    });
  });

  it("stores a manual theme and removes it on return", () => {
    const { storage, values } = fixture();

    const preferences = new Preferences(storage, {
      theme: "dark",
      languages: ["en"],
    });

    preferences.toggleTheme();

    expect(preferences.getSnapshot().theme).toBe("light");
    expect(values.get(PREFERENCE_KEYS.theme)).toBe("light");

    preferences.toggleTheme();

    expect(preferences.getSnapshot().themeMode).toBe("system");
    expect(values.has(PREFERENCE_KEYS.theme)).toBe(false);
  });

  it("uses English as the baseline for unsupported system languages", () => {
    const { storage, values } = fixture();

    const preferences = new Preferences(storage, {
      theme: "light",
      languages: ["es-ES"],
    });

    preferences.toggleLanguage();

    expect(preferences.getSnapshot().language).toBe("ru");
    expect(values.get(PREFERENCE_KEYS.language)).toBe("ru");

    preferences.toggleLanguage();

    expect(preferences.getSnapshot().language).toBe("en");
    expect(preferences.getSnapshot().languageMode).toBe("system");
    expect(values.has(PREFERENCE_KEYS.language)).toBe(false);
  });

  it("keeps working when storage is unavailable", () => {
    const storage = createSafeStorage(() => {
      throw new Error("Unavailable");
    });

    const preferences = new Preferences(storage, {
      theme: "light",
      languages: ["en"],
    });

    preferences.toggleTheme();
    preferences.toggleLanguage();

    expect(preferences.getSnapshot()).toEqual({
      theme: "dark",
      language: "ru",
      themeMode: "manual",
      languageMode: "manual",
      storageFailed: true,
    });
  });

  it("follows system changes only for non-overridden values", () => {
    const { storage } = fixture();

    const preferences = new Preferences(storage, {
      theme: "light",
      languages: ["en"],
    });

    preferences.toggleLanguage();

    preferences.updateSystem({
      theme: "dark",
      languages: ["en"],
    });

    expect(preferences.getSnapshot().theme).toBe("dark");
    expect(preferences.getSnapshot().language).toBe("ru");
  });

  it("does not erase manual mode when the system later matches it", () => {
    const { storage, values } = fixture();

    const preferences = new Preferences(storage, {
      theme: "light",
      languages: ["en"],
    });

    preferences.toggleTheme();

    preferences.updateSystem({
      theme: "dark",
      languages: ["en"],
    });

    expect(preferences.getSnapshot().theme).toBe("dark");
    expect(preferences.getSnapshot().themeMode).toBe("manual");
    expect(values.get(PREFERENCE_KEYS.theme)).toBe("dark");
  });

  it("restores valid stored overrides", () => {
    const { storage } = fixture({
      [PREFERENCE_KEYS.theme]: "dark",
      [PREFERENCE_KEYS.language]: "ru",
    });

    const preferences = new Preferences(storage, {
      theme: "light",
      languages: ["en"],
    });

    expect(preferences.getSnapshot().themeMode).toBe("manual");
    expect(preferences.getSnapshot().languageMode).toBe("manual");
  });

  it("discards invalid stored values", () => {
    const { storage, values } = fixture({
      [PREFERENCE_KEYS.theme]: "purple",
      [PREFERENCE_KEYS.language]: "unknown",
    });

    const preferences = new Preferences(storage, {
      theme: "light",
      languages: ["en"],
    });

    expect(preferences.getSnapshot().theme).toBe("light");
    expect(preferences.getSnapshot().language).toBe("en");

    expect(values.has(PREFERENCE_KEYS.theme)).toBe(false);
    expect(values.has(PREFERENCE_KEYS.language)).toBe(false);
  });

  it("supports unsubscribing", () => {
    const { storage } = fixture();

    const preferences = new Preferences(storage, {
      theme: "light",
      languages: ["en"],
    });

    const listener = vi.fn();
    const unsubscribe = preferences.subscribe(listener);

    preferences.toggleTheme();
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    preferences.toggleTheme();

    expect(listener).toHaveBeenCalledTimes(1);
  });
});
