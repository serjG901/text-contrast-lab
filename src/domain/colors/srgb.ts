export type Channels = readonly [number, number, number];

export interface SRGB {
  readonly space: "srgb";
  readonly channels: Channels;
  readonly alpha: number;
}

export interface OpaqueSRGB extends SRGB {
  readonly alpha: 1;
}

export interface ColorInput {
  readonly notation: string;
  readonly color: SRGB;
}

export type ColorErrorCode =
  | "invalid-color"
  | "invalid-alpha"
  | "invalid-hex"
  | "opaque-required"
  | "invalid-mix";

export class ColorError extends Error {
  constructor(public readonly code: ColorErrorCode) {
    super(code);
    this.name = "ColorError";
  }
}

function unit(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

export function assertSRGB(color: SRGB): void {
  if (
    color.space !== "srgb" ||
    color.channels.length !== 3 ||
    !color.channels.every(unit)
  ) {
    throw new ColorError("invalid-color");
  }

  if (!unit(color.alpha)) {
    throw new ColorError("invalid-alpha");
  }
}

export function srgb(channels: Channels, alpha = 1): SRGB {
  const result: SRGB = {
    space: "srgb",
    channels: [channels[0], channels[1], channels[2]],
    alpha,
  };

  assertSRGB(result);
  return result;
}

export function opaque(channels: Channels): OpaqueSRGB {
  const result = srgb(channels);

  return {
    ...result,
    alpha: 1,
  };
}

export function requireOpaque(color: SRGB): OpaqueSRGB {
  assertSRGB(color);

  if (color.alpha !== 1) {
    throw new ColorError("opaque-required");
  }

  return opaque(color.channels);
}

export function copyColor(color: SRGB): SRGB {
  assertSRGB(color);
  return srgb(color.channels, color.alpha);
}

/**
 * Only CSS HEX notation, with or without #.
 * Not a general CSS parser.
 */
export function parseHex(notation: string): ColorInput {
  const digits = notation.trim().replace(/^#/, "");

  if (!/^(?:[a-f\d]{3}|[a-f\d]{4}|[a-f\d]{6}|[a-f\d]{8})$/i.test(digits)) {
    throw new ColorError("invalid-hex");
  }

  const full =
    digits.length <= 4
      ? [...digits].map((character) => character.repeat(2)).join("")
      : digits;

  const byte = (offset: number): number =>
    Number.parseInt(full.slice(offset, offset + 2), 16) / 255;

  return {
    notation,
    color: srgb([byte(0), byte(2), byte(4)], full.length === 8 ? byte(6) : 1),
  };
}

export function toCSS(color: SRGB): string {
  assertSRGB(color);

  return `color(srgb ${color.channels.join(" ")} ` + `/ ${color.alpha})`;
}

/**
 * Source-over in encoded sRGB over one opaque backdrop.
 *
 * This policy is explicit. Browser rendering must be checked
 * before declaring the transparent UI scenario supported.
 */
export function over(source: SRGB, backdrop: OpaqueSRGB): OpaqueSRGB {
  assertSRGB(source);
  const background = requireOpaque(backdrop);

  return opaque([
    source.channels[0] * source.alpha +
      background.channels[0] * (1 - source.alpha),

    source.channels[1] * source.alpha +
      background.channels[1] * (1 - source.alpha),

    source.channels[2] * source.alpha +
      background.channels[2] * (1 - source.alpha),
  ]);
}

/**
 * Mix towards black (negative) or white (positive).
 * Amount: -0.5…0.5. Source alpha is preserved.
 *
 * This is not an adjustment of perceptual lightness.
 */
export function shade(source: SRGB, amount: number): SRGB {
  assertSRGB(source);

  if (!Number.isFinite(amount) || amount < -0.5 || amount > 0.5) {
    throw new ColorError("invalid-mix");
  }

  const fraction = Math.abs(amount);
  const target = amount < 0 ? 0 : 1;

  return srgb(
    [
      source.channels[0] * (1 - fraction) + target * fraction,
      source.channels[1] * (1 - fraction) + target * fraction,
      source.channels[2] * (1 - fraction) + target * fraction,
    ],
    source.alpha,
  );
}
