import { opaque } from "../../domain/colors/srgb";

import type { OpaqueSRGB } from "../../domain/colors/srgb";

import type { TextBranch } from "../../domain/models/weighted-rgb";

export type ReadColorResult =
  | {
      readonly status: "ok";
      readonly serialized: string;
      readonly color: OpaqueSRGB;
    }
  | {
      readonly status: "unparsed";
      readonly serialized: string;
    }
  | {
      readonly status: "outside-domain";
      readonly serialized: string;
    };

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

function numeric(token: string, scale: number): number | null {
  const input = token.trim();
  const percentage = input.endsWith("%");

  const value = percentage ? input.slice(0, -1) : input;

  if (!NUMBER.test(value)) return null;

  const parsed = Number(value);

  if (!Number.isFinite(parsed)) return null;

  return parsed / (percentage ? 100 : scale);
}

/**
 * Narrow parser for computed:
 * rgb(), rgba(), color(srgb …).
 *
 * Not a user-input CSS parser.
 */
export function parseComputedSRGB(serialized: string): ReadColorResult {
  const input = serialized.trim();

  const srgb = input.match(/^color\(\s*srgb\s+(.+)\)$/i);
  const rgb = input.match(/^rgba?\((.+)\)$/i);

  let tokens: string[];
  let alphaToken: string | undefined;
  let scale: number;

  if (srgb) {
    const parts = srgb[1].split("/");

    if (parts.length > 2) {
      return { status: "unparsed", serialized };
    }

    tokens = parts[0].trim().split(/\s+/);
    alphaToken = parts[1];
    scale = 1;
  } else if (rgb) {
    const body = rgb[1].trim();
    scale = 255;

    if (body.includes(",")) {
      const parts = body.split(",").map((part) => part.trim());

      if (parts.length !== 3 && parts.length !== 4) {
        return { status: "unparsed", serialized };
      }

      tokens = parts.slice(0, 3);
      alphaToken = parts[3];
    } else {
      const parts = body.split("/");

      if (parts.length > 2) {
        return { status: "unparsed", serialized };
      }

      tokens = parts[0].trim().split(/\s+/);
      alphaToken = parts[1];
    }
  } else {
    return { status: "unparsed", serialized };
  }

  if (tokens.length !== 3) {
    return { status: "unparsed", serialized };
  }

  const channels = tokens.map((token) => numeric(token, scale));

  const alpha = alphaToken === undefined ? 1 : numeric(alphaToken, 1);

  if (channels.some((value) => value === null) || alpha === null) {
    return { status: "unparsed", serialized };
  }

  const coordinates = channels as [number, number, number];

  if (alpha !== 1 || coordinates.some((value) => value < 0 || value > 1)) {
    return { status: "outside-domain", serialized };
  }

  return {
    status: "ok",
    serialized,
    color: opaque(coordinates),
  };
}

export function readComputedSRGB(element: Element): ReadColorResult {
  return parseComputedSRGB(getComputedStyle(element).color);
}

/**
 * Strict classification of the diagnostic branch output.
 * No epsilon and no conversion into 8-bit pixels.
 */
export function branchFromColor(color: OpaqueSRGB): TextBranch | null {
  if (color.channels.every((channel) => channel === 1)) {
    return "light";
  }

  if (color.channels.every((channel) => channel === 0)) {
    return "dark";
  }

  return null;
}
