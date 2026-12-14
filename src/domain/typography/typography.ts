export type GenericFont = "system-ui" | "sans-serif" | "serif" | "monospace";

export type TextAlignment = "start" | "center" | "end";

export type FontWeightDescription =
  | number
  | readonly [minimum: number, maximum: number];

export interface LocalFontDescription {
  /**
   * A user-visible filename, not a filesystem path.
   */
  readonly fileName: string;

  readonly fileSize: number;

  /**
   * Supplied metadata, not inferred from font contents.
   */
  readonly weight: FontWeightDescription;

  readonly style: "normal";
}

export interface GoogleFontDescription {
  /**
   * A single family name, not CSS or an arbitrary URL.
   */
  readonly family: string;

  /**
   * Weight requested from the provider.
   * Separate from the sample's current font-weight.
   */
  readonly requestedWeight: number;
}

export type FontChoice =
  | {
      readonly kind: "generic";
      readonly family: GenericFont;
    }
  | {
      readonly kind: "named";
      readonly name: string;
      readonly fallback: GenericFont;
    }
  | {
      readonly kind: "local";
      readonly description: LocalFontDescription;
      readonly fallback: GenericFont;
    }
  | {
      readonly kind: "google";
      readonly description: GoogleFontDescription;
      readonly fallback: GenericFont;
    };

export interface Typography {
  readonly font: FontChoice;

  /** CSS pixels. */
  readonly size: number;

  /** CSS font-weight requested by the sample. */
  readonly weight: number;

  /** Unitless line-height. */
  readonly lineHeight: number;

  readonly alignment: TextAlignment;
}

export type TypographyErrorCode =
  | "invalid-font"
  | "invalid-size"
  | "invalid-weight"
  | "invalid-line-height"
  | "invalid-alignment";

export class TypographyError extends Error {
  constructor(public readonly code: TypographyErrorCode) {
    super(code);
    this.name = "TypographyError";
  }
}

const GENERIC_FONTS: readonly GenericFont[] = [
  "system-ui",
  "sans-serif",
  "serif",
  "monospace",
];

function isGeneric(value: unknown): value is GenericFont {
  return GENERIC_FONTS.includes(value as GenericFont);
}

export function validWeightDescription(weight: FontWeightDescription): boolean {
  if (typeof weight === "number") {
    return Number.isFinite(weight) && weight >= 100 && weight <= 900;
  }

  return (
    Array.isArray(weight) &&
    weight.length === 2 &&
    weight.every(
      (value) => Number.isFinite(value) && value >= 100 && value <= 900,
    ) &&
    weight[0] <= weight[1]
  );
}

export function assertFontChoice(font: FontChoice): void {
  switch (font.kind) {
    case "generic":
      if (!isGeneric(font.family)) {
        throw new TypographyError("invalid-font");
      }
      return;

    case "named":
      if (
        typeof font.name !== "string" ||
        font.name.trim() === "" ||
        Array.from(font.name).length > 100 ||
        /[\u0000-\u001f\u007f]/u.test(font.name) ||
        !isGeneric(font.fallback)
      ) {
        throw new TypographyError("invalid-font");
      }
      return;

    case "local": {
      const description = font.description;

      if (
        !description ||
        typeof description.fileName !== "string" ||
        description.fileName.trim() === "" ||
        Array.from(description.fileName).length > 255 ||
        /[\u0000-\u001f\u007f/\\]/u.test(description.fileName) ||
        !Number.isSafeInteger(description.fileSize) ||
        description.fileSize <= 0 ||
        description.style !== "normal" ||
        !validWeightDescription(description.weight) ||
        !isGeneric(font.fallback)
      ) {
        throw new TypographyError("invalid-font");
      }

      return;
    }

    case "google": {
      const description = font.description;

      if (
        !description ||
        typeof description.family !== "string" ||
        description.family.trim() === "" ||
        description.family !==
          description.family.trim().replace(/\s+/gu, " ") ||
        Array.from(description.family).length > 100 ||
        !/^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u.test(description.family) ||
        !Number.isInteger(description.requestedWeight) ||
        description.requestedWeight < 100 ||
        description.requestedWeight > 900 ||
        !isGeneric(font.fallback)
      ) {
        throw new TypographyError("invalid-font");
      }

      return;
    }

    default:
      throw new TypographyError("invalid-font");
  }
}

export function copyFontChoice(font: FontChoice): FontChoice {
  assertFontChoice(font);

  switch (font.kind) {
    case "generic":
      return { ...font };

    case "named":
      return { ...font };

    case "local":
      return {
        kind: "local",
        fallback: font.fallback,

        description: {
          fileName: font.description.fileName,
          fileSize: font.description.fileSize,
          style: "normal",

          weight:
            typeof font.description.weight === "number"
              ? font.description.weight
              : [font.description.weight[0], font.description.weight[1]],
        },
      };

    case "google":
      return {
        kind: "google",
        fallback: font.fallback,

        description: {
          family: font.description.family,
          requestedWeight: font.description.requestedWeight,
        },
      };
  }
}

export function defaultTypography(): Typography {
  return {
    font: {
      kind: "generic",
      family: "system-ui",
    },

    size: 20,
    weight: 500,
    lineHeight: 1.5,
    alignment: "start",
  };
}

export function assertTypography(value: Typography): void {
  assertFontChoice(value.font);

  if (!Number.isFinite(value.size) || value.size < 10 || value.size > 96) {
    throw new TypographyError("invalid-size");
  }

  if (
    !Number.isFinite(value.weight) ||
    value.weight < 100 ||
    value.weight > 900
  ) {
    throw new TypographyError("invalid-weight");
  }

  if (
    !Number.isFinite(value.lineHeight) ||
    value.lineHeight < 1 ||
    value.lineHeight > 2.5
  ) {
    throw new TypographyError("invalid-line-height");
  }

  if (
    value.alignment !== "start" &&
    value.alignment !== "center" &&
    value.alignment !== "end"
  ) {
    throw new TypographyError("invalid-alignment");
  }
}

export function copyTypography(value: Typography): Typography {
  assertTypography(value);

  return {
    font: copyFontChoice(value.font),

    size: value.size,
    weight: value.weight,
    lineHeight: value.lineHeight,
    alignment: value.alignment,
  };
}
