import { LocalFontResource } from "../../browser/fonts/local-font";

import type {
  LoadedLocalFont,
  LocalFontOptions,
} from "../../browser/fonts/local-font";

import { GoogleFontResource } from "../../browser/fonts/google-font";

import type {
  GoogleFontRequest,
  LoadedGoogleFont,
} from "../../browser/fonts/google-font";

import type { FontBinding } from "../../browser/fonts/font-binding";

import { copyFontChoice } from "../../domain/typography/typography";

import type { FontChoice } from "../../domain/typography/typography";

type ResourceSource = "local" | "google";

export interface FontResourceState {
  readonly loading: ResourceSource | null;

  readonly error: {
    readonly source: ResourceSource;
    readonly code: string;
  } | null;

  readonly cancelled: ResourceSource | null;

  /**
   * The resource owned by this tab, not a declaration
   * that all requested characters or weights are available.
   */
  readonly connected: FontChoice | null;
}

interface LocalResourcePort {
  load(file: File, options: LocalFontOptions): Promise<LoadedLocalFont>;

  cancelPending(): void;
  clear(): void;
  dispose(): void;
}

interface GoogleResourcePort {
  load(request: GoogleFontRequest): Promise<LoadedGoogleFont>;

  cancelPending(): void;
  clear(): void;
  dispose(): void;
}

export interface FontResourcePorts {
  readonly local: LocalResourcePort;
  readonly google: GoogleResourcePort;
}

function choiceKey(choice: FontChoice): string {
  return JSON.stringify(choice);
}

function errorCode(error: unknown): string {
  if (
    error !== null &&
    typeof error === "object" &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }

  return "load-failed";
}

function createResources(): FontResourcePorts {
  return {
    local: new LocalFontResource(),
    google: new GoogleFontResource(),
  };
}

/**
 * Owns font resources for the current application session.
 *
 * Portable font descriptions do not reconnect resources.
 * Call reset() when importing/replacing an experiment.
 */
export class FontController {
  private readonly resources: FontResourcePorts;

  private connectedChoice: FontChoice | null = null;
  private connectedBinding: FontBinding | null = null;

  private loadingSource: ResourceSource | null = null;

  private errorValue: FontResourceState["error"] = null;
  private cancelledSource: ResourceSource | null = null;

  private sequence = 0;
  private disposed = false;

  constructor(
    private readonly onApplied: (choice: FontChoice) => void,
    private readonly onStateChange: () => void,

    resources?: FontResourcePorts,
  ) {
    this.resources = resources ?? createResources();
  }

  getSnapshot(): FontResourceState {
    return {
      loading: this.loadingSource,

      error: this.errorValue ? { ...this.errorValue } : null,

      cancelled: this.cancelledSource,

      connected: this.connectedChoice
        ? copyFontChoice(this.connectedChoice)
        : null,
    };
  }

  bindingFor(choice: FontChoice): FontBinding | undefined {
    if (
      !this.connectedChoice ||
      !this.connectedBinding ||
      choiceKey(choice) !== choiceKey(this.connectedChoice)
    ) {
      return undefined;
    }

    return { ...this.connectedBinding };
  }

  /**
   * Reconcile accepted typography with the resource owner.
   *
   * Does not cancel loading a candidate while the old source
   * remains the accepted configuration.
   */
  reconcile(choice: FontChoice): void {
    if (!this.connectedChoice) return;

    if (choiceKey(choice) === choiceKey(this.connectedChoice)) {
      return;
    }

    this.releaseConnected();
  }

  async loadLocal(file: File, options: LocalFontOptions): Promise<void> {
    const ticket = this.begin("local");
    if (ticket === null) return;

    let loaded: LoadedLocalFont;

    try {
      loaded = await this.resources.local.load(file, options);
    } catch (error) {
      this.failed(ticket, "local", error);
      return;
    }

    if (!this.isCurrent(ticket)) return;

    const choice: FontChoice = {
      kind: "local",
      fallback: "sans-serif",

      description: {
        fileName: loaded.fileName,
        fileSize: loaded.fileSize,
        style: "normal",

        weight:
          typeof loaded.weight === "number"
            ? loaded.weight
            : [loaded.weight[0], loaded.weight[1]],
      },
    };

    this.apply(ticket, choice, {
      kind: "local",
      family: loaded.family,
    });
  }

  async loadGoogle(request: GoogleFontRequest): Promise<void> {
    const ticket = this.begin("google");
    if (ticket === null) return;

    let loaded: LoadedGoogleFont;

    try {
      loaded = await this.resources.google.load(request);
    } catch (error) {
      this.failed(ticket, "google", error);
      return;
    }

    if (!this.isCurrent(ticket)) return;

    const choice: FontChoice = {
      kind: "google",
      fallback: "sans-serif",

      description: {
        family: loaded.family,
        requestedWeight: loaded.weight,
      },
    };

    this.apply(ticket, choice, {
      kind: "google",
      family: loaded.family,
      requestedWeight: loaded.weight,
    });
  }

  cancelPending(): void {
    if (this.disposed) return;

    const source = this.loadingSource;

    this.invalidatePending();

    this.errorValue = null;
    this.cancelledSource = source;

    this.onStateChange();
  }

  /**
   * Import/reset boundary.
   *
   * Even identical metadata must not silently reconnect
   * an existing local or Google resource.
   */
  reset(): void {
    if (this.disposed) return;

    this.invalidatePending();

    this.resources.local.clear();
    this.resources.google.clear();

    this.connectedChoice = null;
    this.connectedBinding = null;

    this.errorValue = null;
    this.cancelledSource = null;

    this.onStateChange();
  }

  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;
    this.sequence++;

    this.resources.local.dispose();
    this.resources.google.dispose();

    this.connectedChoice = null;
    this.connectedBinding = null;
    this.loadingSource = null;
  }

  private begin(source: ResourceSource): number | null {
    if (this.disposed) return null;

    this.invalidatePending();

    this.loadingSource = source;
    this.errorValue = null;
    this.cancelledSource = null;

    const ticket = this.sequence;

    this.onStateChange();

    return ticket;
  }

  private invalidatePending(): void {
    this.sequence++;

    this.resources.local.cancelPending();
    this.resources.google.cancelPending();

    this.loadingSource = null;
  }

  private isCurrent(ticket: number): boolean {
    return !this.disposed && ticket === this.sequence;
  }

  private failed(ticket: number, source: ResourceSource, error: unknown): void {
    if (!this.isCurrent(ticket)) return;

    this.loadingSource = null;

    this.errorValue = {
      source,
      code: errorCode(error),
    };

    /*
     * Keep the previous successfully connected resource.
     */
    this.onStateChange();
  }

  private apply(
    ticket: number,
    choice: FontChoice,
    binding: FontBinding,
  ): void {
    if (!this.isCurrent(ticket)) return;

    const accepted = copyFontChoice(choice);

    /*
     * A successful resource replaces only the other source.
     * Each loader already handles replacement within its own source.
     */
    if (choice.kind === "local") {
      this.resources.google.clear();
    } else {
      this.resources.local.clear();
    }

    this.connectedChoice = accepted;
    this.connectedBinding = { ...binding };

    this.loadingSource = null;
    this.errorValue = null;
    this.cancelledSource = null;

    /*
     * Apply configuration before announcing completion.
     * This callback is an internal application contract;
     * its failure must not be mislabeled as a network/font error.
     */
    try {
      this.onApplied(copyFontChoice(accepted));
    } finally {
      this.onStateChange();
    }
  }

  private releaseConnected(): void {
    if (this.connectedChoice?.kind === "local") {
      this.resources.local.clear();
    } else if (this.connectedChoice?.kind === "google") {
      this.resources.google.clear();
    }

    this.connectedChoice = null;
    this.connectedBinding = null;
  }
}
