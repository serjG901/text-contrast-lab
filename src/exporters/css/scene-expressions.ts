import { assertSRGB, requireOpaque, toCSS } from "../../domain/colors/srgb";

import type { SRGB } from "../../domain/colors/srgb";

import type { Scene, State, StateBackground } from "../../domain/scene/scene";

export interface SceneExpressionBindings {
  /**
   * Trusted generated CSS expressions.
   *
   * All three are provided together, so a function cannot
   * accidentally use a parameterized source with a baked-in
   * alpha or backdrop.
   */
  readonly base: string;
  readonly alpha: string;
  readonly backdrop: string;
}

export interface StatePaintExpression {
  readonly opaque: string;
  readonly alpha: string;
}

export interface SceneExpressions {
  readonly backdrop: string;

  readonly paints: Readonly<Record<State, StatePaintExpression>>;

  readonly backgrounds: Readonly<Record<State, string>>;
  readonly composites: Readonly<Record<State, string>>;
}

function number(value: number): string {
  return Object.is(value, -0) ? "0" : String(value);
}

function opaqueExpression(color: SRGB): string {
  assertSRGB(color);

  return toCSS({
    space: "srgb",
    channels: color.channels,
    alpha: 1,
  });
}

function statePaint(
  initial: StatePaintExpression,
  setting: StateBackground,
): StatePaintExpression {
  switch (setting.kind) {
    case "default":
      return { ...initial };

    case "color":
      assertSRGB(setting.input.color);

      return {
        opaque: opaqueExpression(setting.input.color),
        alpha: number(setting.input.color.alpha),
      };

    case "shade": {
      if (
        !Number.isFinite(setting.amount) ||
        setting.amount < -0.5 ||
        setting.amount > 0.5
      ) {
        throw new Error("invalid-mix");
      }

      const fraction = number(Math.abs(setting.amount));

      const target =
        setting.amount < 0 ? "color(srgb 0 0 0)" : "color(srgb 1 1 1)";

      return {
        opaque: `color-mix(
          in srgb,
          ${initial.opaque} calc((1 - ${fraction}) * 100%),
          ${target} calc(${fraction} * 100%)
        )`,

        alpha: initial.alpha,
      };
    }

    default:
      throw new Error("invalid-state-background");
  }
}

function backgroundExpression(paint: StatePaintExpression): string {
  return `color(from ${paint.opaque} srgb ` + `r g b / ${paint.alpha})`;
}

function compositeExpression(
  paint: StatePaintExpression,
  backdrop: string,
): string {
  return `color-mix(
    in srgb,
    ${paint.opaque} calc(${paint.alpha} * 100%),
    ${backdrop} calc((1 - ${paint.alpha}) * 100%)
  )`;
}

/**
 * Builds the scene's CSS operations.
 *
 * Does not calculate JS composition or select foreground paint.
 *
 * bindings are internal generated expressions, not imported CSS.
 */
export function createSceneExpressions(
  scene: Scene,
  bindings?: SceneExpressionBindings,
): SceneExpressions {
  assertSRGB(scene.background.color);

  const concreteBackdrop = requireOpaque(scene.backdrop);

  const initial: StatePaintExpression = bindings
    ? {
        /*
         * The parameter contract requires opaque colors.
         * Explicit alpha=1 also prevents accidental double alpha
         * in the subsequent color-mix().
         */
        opaque: `color(from ${bindings.base} srgb r g b / 1)`,

        alpha: bindings.alpha,
      }
    : {
        opaque: opaqueExpression(scene.background.color),
        alpha: number(scene.background.color.alpha),
      };

  const backdrop = bindings
    ? `color(from ${bindings.backdrop} srgb r g b / 1)`
    : toCSS(concreteBackdrop);

  const paints: Record<State, StatePaintExpression> = {
    default: initial,

    hover: statePaint(initial, scene.states.hover),

    active: statePaint(initial, scene.states.active),
  };

  return {
    backdrop,
    paints,

    backgrounds: {
      default: backgroundExpression(paints.default),
      hover: backgroundExpression(paints.hover),
      active: backgroundExpression(paints.active),
    },

    composites: {
      default: compositeExpression(paints.default, backdrop),
      hover: compositeExpression(paints.hover, backdrop),
      active: compositeExpression(paints.active, backdrop),
    },
  };
}
