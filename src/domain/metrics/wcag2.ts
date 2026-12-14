import { requireOpaque } from "../colors/srgb";

import type { OpaqueSRGB } from "../colors/srgb";

export interface OpaqueColorPair {
  readonly background: OpaqueSRGB;
  readonly foreground: OpaqueSRGB;
}

export interface WCAG2Result {
  readonly metric: "wcag2";
  readonly implementation: "tcl-wcag2";
  readonly implementationVersion: 1;

  readonly ratio: number;
}

function linearChannel(channel: number): number {
  return channel <= 0.04045
    ? channel / 12.92
    : ((channel + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(color: OpaqueSRGB): number {
  const value = requireOpaque(color);

  return (
    0.2126 * linearChannel(value.channels[0]) +
    0.7152 * linearChannel(value.channels[1]) +
    0.0722 * linearChannel(value.channels[2])
  );
}

export function evaluateWCAG2(pair: OpaqueColorPair): WCAG2Result {
  const background = relativeLuminance(pair.background);
  const foreground = relativeLuminance(pair.foreground);

  return {
    metric: "wcag2",
    implementation: "tcl-wcag2",
    implementationVersion: 1,

    ratio:
      (Math.max(background, foreground) + 0.05) /
      (Math.min(background, foreground) + 0.05),
  };
}
