export const MAX_LOCAL_FONT_BYTES = 10 * 1024 * 1024;

export interface LocalFontOptions {
  /**
   * Weight represented by a static file, or the supported
   * range explicitly supplied for a variable font.
   *
   * The module does not infer this range from the file.
   */
  readonly weight: number | readonly [number, number];
}

export interface LoadedLocalFont {
  /**
   * Internal generated family name.
   * Not intended as a portable reference to the file.
   */
  readonly family: string;

  readonly fileName: string;
  readonly fileSize: number;

  readonly weight: number | readonly [number, number];
}

export type LocalFontErrorCode =
  | "unsupported"
  | "empty-file"
  | "too-large"
  | "unsupported-file"
  | "invalid-weight"
  | "load-failed"
  | "superseded"
  | "disposed";

export class LocalFontError extends Error {
  constructor(
    public readonly code: LocalFontErrorCode,
    options?: ErrorOptions,
  ) {
    super(code, options);
    this.name = "LocalFontError";
  }
}

interface ActiveFont {
  readonly face: FontFace;
  readonly information: LoadedLocalFont;
}

let nextFamilyId = 0;

function weightDescriptor(weight: LocalFontOptions["weight"]): string {
  const values = typeof weight === "number" ? [weight] : [...weight];

  if (
    values.length < 1 ||
    values.length > 2 ||
    !values.every(
      (value) => Number.isFinite(value) && value >= 100 && value <= 900,
    ) ||
    (values.length === 2 && values[0] > values[1])
  ) {
    throw new LocalFontError("invalid-weight");
  }

  return values.join(" ");
}

function copyInformation(information: LoadedLocalFont): LoadedLocalFont {
  return {
    ...information,

    weight:
      typeof information.weight === "number"
        ? information.weight
        : [information.weight[0], information.weight[1]],
  };
}

/**
 * Owns one active local font resource.
 *
 * File contents are passed directly to FontFace.
 * No network request, object URL or persistent storage.
 *
 * The owner must remove the internal family from sample
 * typography when clearing this resource.
 */
export class LocalFontResource {
  private active: ActiveFont | null = null;

  private sequence = 0;
  private disposed = false;

  get current(): LoadedLocalFont | null {
    return this.active ? copyInformation(this.active.information) : null;
  }

  async load(file: File, options: LocalFontOptions): Promise<LoadedLocalFont> {
    this.assertActive();

    if (
      typeof FontFace !== "function" ||
      typeof document === "undefined" ||
      !document.fonts
    ) {
      throw new LocalFontError("unsupported");
    }

    if (file.size === 0) {
      throw new LocalFontError("empty-file");
    }

    if (file.size > MAX_LOCAL_FONT_BYTES) {
      throw new LocalFontError("too-large");
    }

    /*
     * This is a supported-format boundary, not a security proof.
     * The browser's font decoder still validates the contents.
     */
    if (!/\.(?:woff2?|ttf|otf)$/iu.test(file.name)) {
      throw new LocalFontError("unsupported-file");
    }

    const weight = weightDescriptor(options.weight);

    const sequence = ++this.sequence;
    const family = `tcl-local-font-${++nextFamilyId}`;

    let candidate: FontFace | null = null;

    try {
      const buffer = await file.arrayBuffer();
      this.assertCurrent(sequence);

      candidate = new FontFace(family, buffer, {
        style: "normal",
        weight,
      });

      await candidate.load();
      this.assertCurrent(sequence);

      const information: LoadedLocalFont = {
        family,
        fileName: file.name,
        fileSize: file.size,

        weight:
          typeof options.weight === "number"
            ? options.weight
            : [options.weight[0], options.weight[1]],
      };

      /*
       * Register only after successful decoding.
       * Keep the previous active face if registration fails.
       */
      document.fonts.add(candidate);

      const previous = this.active;

      this.active = {
        face: candidate,
        information,
      };

      if (previous) {
        document.fonts.delete(previous.face);
      }

      return copyInformation(information);
    } catch (error) {
      /*
       * A stale or cancelled operation must never become
       * the current font or replace the previous one.
       */
      if (
        error instanceof LocalFontError &&
        (error.code === "superseded" || error.code === "disposed")
      ) {
        throw error;
      }

      if (this.disposed) {
        throw new LocalFontError("disposed");
      }

      if (sequence !== this.sequence) {
        throw new LocalFontError("superseded");
      }

      throw new LocalFontError("load-failed", {
        cause: error,
      });
    }
  }

  /**
   * Cancels applying a pending load.
   *
   * FontFace decoding itself has no AbortSignal here.
   * A completed stale result is ignored.
   * The current active font remains available.
   */
  cancelPending(): void {
    this.assertActive();
    this.sequence++;
  }

  clear(): void {
    this.assertActive();

    this.sequence++;

    if (this.active) {
      document.fonts.delete(this.active.face);
      this.active = null;
    }
  }

  dispose(): void {
    if (this.disposed) return;

    this.sequence++;

    if (this.active) {
      document.fonts.delete(this.active.face);
      this.active = null;
    }

    this.disposed = true;
  }

  private assertCurrent(sequence: number): void {
    this.assertActive();

    if (sequence !== this.sequence) {
      throw new LocalFontError("superseded");
    }
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new LocalFontError("disposed");
    }
  }
}
