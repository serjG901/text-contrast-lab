import { toCSS } from "../../domain/colors/srgb";

import {
  assertGeometry,
  assertSampleKind,
} from "../../domain/experiment/presentation";

import type {
  SampleGeometry,
  SampleKind,
} from "../../domain/experiment/presentation";

import { assertTypography } from "../../domain/typography/typography";

import type { Typography } from "../../domain/typography/typography";

import { resolveFontFamily } from "../fonts/font-binding";

import type { FontBinding } from "../fonts/font-binding";

export interface StyleDeclaration {
  readonly property: string;
  readonly value: string;
}

function px(value: number): string {
  return `${Object.is(value, -0) ? 0 : value}px`;
}

export function componentDeclarations(
  kind: SampleKind,
  geometry: SampleGeometry,
  typography: Typography,
  fontBinding?: FontBinding,
): readonly StyleDeclaration[] {
  assertSampleKind(kind);
  assertGeometry(geometry);
  assertTypography(typography);

  const { padding, shadow } = geometry;

  const boxShadow = shadow.enabled
    ? [
        px(shadow.offsetX),
        px(shadow.offsetY),
        px(shadow.blur),
        px(shadow.spread),
        toCSS(shadow.color),
      ].join(" ")
    : "none";

  return [
    { property: "box-sizing", value: "border-box" },

    { property: "display", value: "block" },

    {
      property: "width",
      value: geometry.width === "fill" ? "100%" : "fit-content",
    },

    { property: "max-width", value: "100%" },
    { property: "min-width", value: "0" },

    {
      property: "padding",
      value: [
        px(padding.top),
        px(padding.right),
        px(padding.bottom),
        px(padding.left),
      ].join(" "),
    },

    {
      property: "border-radius",
      value: px(geometry.radius),
    },

    /*
     * Remove user-agent button styling that could make model
     * comparisons depend on browser-specific decoration.
     *
     * A separate visible :focus-visible outline is mandatory.
     */
    { property: "appearance", value: "none" },
    { property: "border", value: "0" },
    { property: "margin", value: "0" },
    { property: "background-image", value: "none" },

    { property: "box-shadow", value: boxShadow },

    {
      property: "font-family",
      value: resolveFontFamily(typography.font, fontBinding).cssFamily,
    },

    {
      property: "font-size",
      value: px(typography.size),
    },

    {
      property: "font-weight",
      value: String(typography.weight),
    },

    {
      property: "line-height",
      value: String(typography.lineHeight),
    },

    { property: "font-style", value: "normal" },
    { property: "font-variant", value: "normal" },
    { property: "font-stretch", value: "normal" },

    { property: "letter-spacing", value: "normal" },
    { property: "word-spacing", value: "normal" },

    { property: "text-align", value: typography.alignment },
    { property: "text-transform", value: "none" },
    { property: "text-decoration", value: "none" },

    { property: "white-space", value: "pre-wrap" },
    { property: "overflow-wrap", value: "anywhere" },

    {
      property: "cursor",
      value: kind === "button" ? "pointer" : "auto",
    },
  ];
}

/**
 * Applies declarations owned by the sample presentation module.
 *
 * Does not replace the complete style attribute and therefore
 * does not remove color-execution custom properties.
 */
export function applyComponentStyle(
  element: HTMLElement,
  kind: SampleKind,
  geometry: SampleGeometry,
  typography: Typography,
  fontBinding?: FontBinding,
): void {
  const declarations = componentDeclarations(
    kind,
    geometry,
    typography,
    fontBinding,
  );

  for (const declaration of declarations) {
    element.style.setProperty(declaration.property, declaration.value);
  }
}
