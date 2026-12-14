import { assertSRGB, copyColor, srgb } from "../colors/srgb";

import type { SRGB } from "../colors/srgb";

export type SampleKind = "block" | "tag" | "button";

export type ComponentWidth = "content" | "fill";

export interface Padding {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export interface Shadow {
  readonly enabled: boolean;

  readonly offsetX: number;
  readonly offsetY: number;
  readonly blur: number;
  readonly spread: number;

  readonly color: SRGB;
}

export interface SampleGeometry {
  readonly padding: Padding;
  readonly radius: number;
  readonly width: ComponentWidth;

  /**
   * Width of the scene's content area in CSS pixels.
   * The same value is used by all comparison columns.
   */
  readonly sceneWidth: number;

  readonly shadow: Shadow;
}

export interface SampleContent {
  readonly label: string;
  readonly text: string;
}

export type PresentationErrorCode =
  | "invalid-kind"
  | "invalid-padding"
  | "invalid-radius"
  | "invalid-width"
  | "invalid-scene-width"
  | "invalid-shadow"
  | "invalid-content";

export class PresentationError extends Error {
  constructor(public readonly code: PresentationErrorCode) {
    super(code);
    this.name = "PresentationError";
  }
}

function inRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

export function defaultGeometry(kind: SampleKind): SampleGeometry {
  assertSampleKind(kind);

  return {
    padding:
      kind === "block"
        ? { top: 24, right: 24, bottom: 24, left: 24 }
        : { top: 10, right: 16, bottom: 10, left: 16 },

    radius: kind === "block" ? 0 : 6,
    width: kind === "block" ? "fill" : "content",

    sceneWidth: 320,

    shadow: {
      enabled: false,
      offsetX: 0,
      offsetY: 4,
      blur: 12,
      spread: 0,
      color: srgb([0, 0, 0], 0.2),
    },
  };
}

export function assertSampleKind(kind: SampleKind): void {
  if (kind !== "block" && kind !== "tag" && kind !== "button") {
    throw new PresentationError("invalid-kind");
  }
}

export function assertGeometry(geometry: SampleGeometry): void {
  const padding = geometry.padding;

  if (
    ![padding.top, padding.right, padding.bottom, padding.left].every((value) =>
      inRange(value, 0, 128),
    )
  ) {
    throw new PresentationError("invalid-padding");
  }

  if (!inRange(geometry.radius, 0, 256)) {
    throw new PresentationError("invalid-radius");
  }

  if (geometry.width !== "content" && geometry.width !== "fill") {
    throw new PresentationError("invalid-width");
  }

  if (!inRange(geometry.sceneWidth, 160, 960)) {
    throw new PresentationError("invalid-scene-width");
  }

  const shadow = geometry.shadow;

  if (
    typeof shadow.enabled !== "boolean" ||
    !inRange(shadow.offsetX, -64, 64) ||
    !inRange(shadow.offsetY, -64, 64) ||
    !inRange(shadow.blur, 0, 128) ||
    !inRange(shadow.spread, -64, 64)
  ) {
    throw new PresentationError("invalid-shadow");
  }

  assertSRGB(shadow.color);
}

export function assertContent(content: SampleContent): void {
  if (typeof content.label !== "string" || typeof content.text !== "string") {
    throw new PresentationError("invalid-content");
  }
}

export function copyGeometry(geometry: SampleGeometry): SampleGeometry {
  assertGeometry(geometry);

  return {
    padding: { ...geometry.padding },
    radius: geometry.radius,
    width: geometry.width,
    sceneWidth: geometry.sceneWidth,

    shadow: {
      ...geometry.shadow,
      color: copyColor(geometry.shadow.color),
    },
  };
}

export function sampleText(kind: SampleKind, content: SampleContent): string {
  assertSampleKind(kind);
  assertContent(content);

  return kind === "block" ? content.text : content.label;
}
