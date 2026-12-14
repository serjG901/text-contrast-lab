export interface GoogleFontRequest {
  readonly family: string;
  readonly weight: number;
}

export interface LoadedGoogleFont {
  readonly family: string;
  readonly weight: number;
  readonly stylesheetURL: string;
}

export type GoogleFontErrorCode =
  | "invalid-family"
  | "invalid-weight"
  | "unsupported"
  | "stylesheet-failed"
  | "font-failed"
  | "timeout"
  | "superseded"
  | "disposed";

export class GoogleFontError extends Error {
  constructor(
    public readonly code: GoogleFontErrorCode,
    options?: ErrorOptions,
  ) {
    super(code, options);
    this.name = "GoogleFontError";
  }
}

interface ActiveGoogleFont {
  readonly link: HTMLLinkElement;
  readonly information: LoadedGoogleFont;
}

const LOAD_TIMEOUT = 20_000;

/**
 * A single plain family name, not CSS or an address.
 *
 * Restricting supported input is intentional.
 * This is not a parser for arbitrary CSS font-family values.
 */
export function normalizeGoogleFamily(value: string): string {
  const family = value.trim().replace(/\s+/gu, " ");

  if (
    family === "" ||
    Array.from(family).length > 100 ||
    !/^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u.test(family)
  ) {
    throw new GoogleFontError("invalid-family");
  }

  return family;
}

export function googleFontStylesheetURL(request: GoogleFontRequest): string {
  const family = normalizeGoogleFamily(request.family);

  if (
    !Number.isInteger(request.weight) ||
    request.weight < 100 ||
    request.weight > 900
  ) {
    throw new GoogleFontError("invalid-weight");
  }

  const url = new URL("https://fonts.googleapis.com/css2");

  url.searchParams.set("family", `${family}:wght@${request.weight}`);

  url.searchParams.set("display", "swap");

  return url.href;
}

function cssQuotedString(value: string): string {
  return `"${value.replace(/\\/gu, "\\\\").replace(/"/gu, '\\"')}"`;
}

function abortError(): GoogleFontError {
  return new GoogleFontError("superseded");
}

function loadStylesheet(
  link: HTMLLinkElement,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = (): void => {
      link.removeEventListener("load", loaded);
      link.removeEventListener("error", failed);
      signal.removeEventListener("abort", aborted);
    };

    const loaded = (): void => {
      cleanup();
      resolve();
    };

    const failed = (): void => {
      cleanup();
      reject(new GoogleFontError("stylesheet-failed"));
    };

    const aborted = (): void => {
      cleanup();
      reject(abortError());
    };

    link.addEventListener("load", loaded, { once: true });
    link.addEventListener("error", failed, { once: true });
    signal.addEventListener("abort", aborted, { once: true });

    if (signal.aborted) {
      aborted();
      return;
    }

    document.head.append(link);
  });
}

function waitForFont(
  request: GoogleFontRequest,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const aborted = (): void => {
      signal.removeEventListener("abort", aborted);
      reject(abortError());
    };

    signal.addEventListener("abort", aborted, { once: true });

    if (signal.aborted) {
      aborted();
      return;
    }

    /*
     * Request the family for a known basic sample.
     *
     * This is a resource readiness check, not proof that
     * every user character exists in the font.
     */
    const descriptor = `${request.weight} 16px ${cssQuotedString(request.family)}`;

    void document.fonts.load(descriptor, "Aa0123").then(
      (faces) => {
        signal.removeEventListener("abort", aborted);

        if (signal.aborted) {
          reject(abortError());
          return;
        }

        if (faces.length === 0) {
          reject(new GoogleFontError("font-failed"));
          return;
        }

        resolve();
      },

      (error: unknown) => {
        signal.removeEventListener("abort", aborted);

        reject(
          signal.aborted
            ? abortError()
            : new GoogleFontError("font-failed", {
                cause: error,
              }),
        );
      },
    );
  });
}

/**
 * Owns one active Google Fonts stylesheet.
 *
 * Constructing the resource performs no network request.
 * Only an explicit load() starts loading.
 *
 * Removing a stylesheet releases this owner's reference,
 * but does not guarantee eviction from the browser cache.
 */
export class GoogleFontResource {
  private active: ActiveGoogleFont | null = null;
  private pendingController: AbortController | null = null;

  private sequence = 0;
  private disposed = false;

  get current(): LoadedGoogleFont | null {
    return this.active ? { ...this.active.information } : null;
  }

  async load(input: GoogleFontRequest): Promise<LoadedGoogleFont> {
    this.assertActive();

    const request: GoogleFontRequest = {
      family: normalizeGoogleFamily(input.family),
      weight: input.weight,
    };

    const stylesheetURL = googleFontStylesheetURL(request);

    if (
      typeof document === "undefined" ||
      !document.fonts ||
      typeof document.fonts.load !== "function"
    ) {
      throw new GoogleFontError("unsupported");
    }

    this.cancelPending();

    const sequence = ++this.sequence;
    const controller = new AbortController();

    this.pendingController = controller;

    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = stylesheetURL;

    let timedOut = false;
    let applied = false;

    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, LOAD_TIMEOUT);

    try {
      await loadStylesheet(link, controller.signal);
      this.assertCurrent(sequence);

      await waitForFont(request, controller.signal);
      this.assertCurrent(sequence);

      const information: LoadedGoogleFont = {
        family: request.family,
        weight: request.weight,
        stylesheetURL,
      };

      const previous = this.active;

      this.active = {
        link,
        information,
      };

      applied = true;
      previous?.link.remove();

      return { ...information };
    } catch (error) {
      if (this.disposed) {
        throw new GoogleFontError("disposed");
      }

      if (sequence !== this.sequence) {
        throw new GoogleFontError("superseded");
      }

      if (timedOut) {
        throw new GoogleFontError("timeout");
      }

      if (error instanceof GoogleFontError) {
        throw error;
      }

      throw new GoogleFontError("font-failed", {
        cause: error,
      });
    } finally {
      clearTimeout(timeout);

      if (!applied) {
        link.remove();
      }

      if (this.pendingController === controller) {
        this.pendingController = null;
      }
    }
  }

  cancelPending(): void {
    this.assertActive();

    this.sequence++;
    this.pendingController?.abort();
    this.pendingController = null;
  }

  clear(): void {
    this.assertActive();

    this.cancelPending();

    this.active?.link.remove();
    this.active = null;
  }

  dispose(): void {
    if (this.disposed) return;

    this.sequence++;
    this.pendingController?.abort();
    this.pendingController = null;

    this.active?.link.remove();
    this.active = null;

    this.disposed = true;
  }

  private assertCurrent(sequence: number): void {
    this.assertActive();

    if (sequence !== this.sequence) {
      throw new GoogleFontError("superseded");
    }
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new GoogleFontError("disposed");
    }
  }
}
