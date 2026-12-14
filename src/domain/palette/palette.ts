import { copyColor, srgb, toCSS } from "../colors/srgb";

import type { ColorInput } from "../colors/srgb";

export const MAX_PALETTE_COLORS = 6000;

export interface PaletteColor {
  readonly id: string;
  readonly name: string;
  readonly input: ColorInput;
  readonly role: "color" | "reference";

  /**
   * Original token path within its source document, if imported.
   *
   * Provenance only:
   * - not a globally unique identity;
   * - not derived from the editable display name;
   * - retained after local edits;
   * - not a claim that the current color still equals the source.
   */
  readonly path?: readonly string[];
}

export interface HSLPalette {
  readonly kind: "hsl";
  readonly hueStep: number;
  readonly lightnessStep: number;
  readonly saturation: number;
  readonly alpha: number;
  readonly references: boolean;
}

export interface RGBPalette {
  readonly kind: "rgb";

  /** Integer step in the familiar 0–255 channel scale. */
  readonly channelStep: number;

  readonly alpha: number;

  readonly references: boolean;
}

export interface CustomPalette {
  readonly kind: "custom";

  /**
   * Each color retains its own alpha.
   * No global alpha multiplier is applied.
   *
   * Imported token paths are independent of local row identities.
   */
  readonly colors: readonly {
    readonly id: string;
    readonly name: string;
    readonly input: ColorInput;
    readonly path?: readonly string[];
  }[];
}

export type PaletteDefinition = HSLPalette | RGBPalette | CustomPalette;

export type PaletteErrorCode =
  | "invalid-settings"
  | "too-many-colors"
  | "empty-palette"
  | "invalid-entry"
  | "duplicate-id";

export class PaletteError extends Error {
  constructor(public readonly code: PaletteErrorCode) {
    super(code);
    this.name = "PaletteError";
  }
}

/**
 * Copy optional token provenance across an internal typed boundary.
 *
 * This does not parse DTCG paths or validate a source document.
 * Names are not trimmed, joined, normalized or interpreted.
 */
export function copyPalettePath(
  path: readonly string[] | undefined,
): readonly string[] | undefined {
  if (path === undefined) return undefined;

  if (!Array.isArray(path)) {
    throw new PaletteError("invalid-entry");
  }

  /*
   * Check each position explicitly, including sparse-array holes.
   * Array.prototype.every() alone would skip such holes.
   */
  for (let index = 0; index < path.length; index += 1) {
    if (typeof path[index] !== "string") {
      throw new PaletteError("invalid-entry");
    }
  }

  return [...path];
}

function bounded(
  value: number,
  min: number,
  max: number,
  integer = false,
): void {
  if (
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    (integer && !Number.isInteger(value))
  ) {
    throw new PaletteError("invalid-settings");
  }
}

function inclusive(max: number, step: number): number[] {
  const result: number[] = [];

  for (let value = 0; value <= max; value += step) {
    result.push(value);
  }

  if (result.at(-1) !== max) {
    result.push(max);
  }

  return result;
}

/**
 * HSL coordinates -> encoded sRGB.
 * No conversion to 8-bit channels or HEX.
 */
function hslColor(
  hue: number,
  saturation: number,
  lightness: number,
  alpha: number,
): ColorInput {
  const s = saturation / 100;
  const l = lightness / 100;

  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const secondary = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));

  const offset = l - chroma / 2;

  const channels =
    hue < 60
      ? [chroma, secondary, 0]
      : hue < 120
        ? [secondary, chroma, 0]
        : hue < 180
          ? [0, chroma, secondary]
          : hue < 240
            ? [0, secondary, chroma]
            : hue < 300
              ? [secondary, 0, chroma]
              : [chroma, 0, secondary];

  const color = srgb(
    [channels[0] + offset, channels[1] + offset, channels[2] + offset],
    alpha,
  );

  return {
    notation: `hsl(${hue} ${saturation}% ${lightness}% / ${alpha})`,
    color,
  };
}

function referenceColors(alpha: number): PaletteColor[] {
  const values = [
    { id: "black", channels: [0, 0, 0] as const },
    {
      id: "gray",
      channels: [128 / 255, 128 / 255, 128 / 255] as const,
    },
    { id: "white", channels: [1, 1, 1] as const },
  ];

  return values.map(({ id, channels }) => {
    const color = srgb(channels, alpha);

    return {
      id: `reference-${id}`,
      name: id,
      input: {
        notation: toCSS(color),
        color,
      },
      role: "reference",
    };
  });
}

/**
 * Validates and returns independent palette data.
 *
 * Reference names are technical keys. The interface supplies
 * their localized descriptions.
 */
export function createPalette(definition: PaletteDefinition): PaletteColor[] {
  if (definition.kind === "custom") {
    if (definition.colors.length === 0) {
      throw new PaletteError("empty-palette");
    }

    if (definition.colors.length > MAX_PALETTE_COLORS) {
      throw new PaletteError("too-many-colors");
    }

    const ids = new Set<string>();

    return definition.colors.map((entry) => {
      if (
        typeof entry.id !== "string" ||
        entry.id.trim() === "" ||
        entry.id.length > 100 ||
        typeof entry.name !== "string" ||
        Array.from(entry.name).length > 100
      ) {
        throw new PaletteError("invalid-entry");
      }

      if (ids.has(entry.id)) {
        throw new PaletteError("duplicate-id");
      }

      ids.add(entry.id);

      const path = copyPalettePath(entry.path);

      return {
        id: entry.id,
        name: entry.name,

        input: {
          notation: entry.input.notation,
          color: copyColor(entry.input.color),
        },

        role: "color",

        ...(path === undefined ? {} : { path }),
      };
    });
  }

  bounded(definition.alpha, 0, 1);

  if (typeof definition.references !== "boolean") {
    throw new PaletteError("invalid-settings");
  }

  const result: PaletteColor[] = [];
  const seen = new Set<string>();

  const referenceCount = definition.references ? 3 : 0;
  const generatedLimit = MAX_PALETTE_COLORS - referenceCount;

  function add(input: ColorInput, name: string): void {
    /*
     * Deduplicate exact generated coordinates only.
     * Do not merge nearby colors using an undocumented tolerance.
     */
    const key = toCSS(input.color);

    if (seen.has(key)) return;

    if (result.length >= generatedLimit) {
      throw new PaletteError("too-many-colors");
    }

    seen.add(key);

    result.push({
      id: `generated-${result.length}`,
      name,
      input,
      role: "color",
    });
  }

  if (definition.kind === "hsl") {
    bounded(definition.hueStep, 1, 360, true);
    bounded(definition.lightnessStep, 1, 100, true);
    bounded(definition.saturation, 0, 100);

    for (const lightness of inclusive(100, definition.lightnessStep)) {
      for (let hue = 0; hue < 360; hue += definition.hueStep) {
        add(
          hslColor(hue, definition.saturation, lightness, definition.alpha),
          `HSL ${hue} / ${definition.saturation} / ${lightness}`,
        );
      }
    }
  } else if (definition.kind === "rgb") {
    bounded(definition.channelStep, 1, 255, true);

    const channels = inclusive(255, definition.channelStep);

    if (channels.length ** 3 + referenceCount > MAX_PALETTE_COLORS) {
      throw new PaletteError("too-many-colors");
    }

    for (const red of channels) {
      for (const green of channels) {
        for (const blue of channels) {
          const color = srgb(
            [red / 255, green / 255, blue / 255],
            definition.alpha,
          );

          add(
            {
              notation: `rgb(${red} ${green} ${blue} / ${definition.alpha})`,
              color,
            },
            `RGB ${red} / ${green} / ${blue}`,
          );
        }
      }
    }
  } else {
    throw new PaletteError("invalid-settings");
  }

  if (definition.references) {
    result.push(...referenceColors(definition.alpha));
  }

  return result;
}

/**
 * Unique non-service inputs for a future fitting operation.
 *
 * Named roles remain unchanged in the displayed palette.
 * Alpha is part of color identity.
 *
 * Token provenance does not affect numerical color identity.
 */
export function uniquePaletteInputs(
  colors: readonly PaletteColor[],
): ColorInput[] {
  const unique = new Map<string, ColorInput>();

  for (const entry of colors) {
    if (entry.role !== "color") continue;

    const key = toCSS(entry.input.color);

    if (!unique.has(key)) {
      unique.set(key, {
        notation: entry.input.notation,
        color: copyColor(entry.input.color),
      });
    }
  }

  return [...unique.values()];
}
