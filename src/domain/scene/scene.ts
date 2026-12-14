import { copyColor, over, requireOpaque, shade } from "../colors/srgb";

import type { ColorInput, OpaqueSRGB, SRGB } from "../colors/srgb";

export type State = "default" | "hover" | "active";

export const STATES: readonly State[] = ["default", "hover", "active"];

export type TextPolicy = "preserve-default" | "recalculate";

export type StateBackground =
  | {
      readonly kind: "default";
    }
  | {
      /**
       * Mix the default background with opaque black/white
       * in encoded sRGB, preserving source alpha.
       *
       * Negative: black.
       * Positive: white.
       */
      readonly kind: "shade";
      readonly amount: number;
    }
  | {
      /**
       * Independent state color, including its own alpha.
       */
      readonly kind: "color";
      readonly input: ColorInput;
    };

export interface Scene {
  /**
   * A concrete opaque color.
   *
   * System preferences are resolved by the application before
   * entering the computational pipeline.
   */
  readonly backdrop: OpaqueSRGB;

  /**
   * Original default background, including alpha.
   */
  readonly background: ColorInput;

  readonly states: {
    readonly hover: StateBackground;
    readonly active: StateBackground;
  };
}

export interface ResolvedState {
  readonly state: State;

  /**
   * Actual background paint before composition.
   */
  readonly background: SRGB;

  /**
   * Opaque result of composition over the scene backdrop.
   */
  readonly composite: OpaqueSRGB;
}

export interface ResolvedScene {
  readonly backdrop: OpaqueSRGB;

  readonly composition: "source-over-encoded-srgb";

  readonly states: Readonly<Record<State, ResolvedState>>;
}

export class SceneError extends Error {
  constructor(public readonly code: "invalid-state-background") {
    super(code);
    this.name = "SceneError";
  }
}

/**
 * Resolves a state background mathematically.
 *
 * This function does not perform composition.
 * Both non-default states are derived from default,
 * not successively from each other.
 */
function backgroundFor(initial: SRGB, setting: StateBackground): SRGB {
  switch (setting.kind) {
    case "default":
      return copyColor(initial);

    case "shade":
      return shade(initial, setting.amount);

    case "color":
      return copyColor(setting.input.color);

    default:
      throw new SceneError("invalid-state-background");
  }
}

/**
 * Independent JS reference for scene preparation.
 *
 * This is not the CSS preview's source of composed colors.
 * The CSS scenario performs its own state operations
 * and composition.
 *
 * Does not read the DOM, system theme or storage.
 */
export function resolveScene(scene: Scene): ResolvedScene {
  const backdrop = requireOpaque(scene.backdrop);
  const initial = copyColor(scene.background.color);

  const backgrounds: Record<State, SRGB> = {
    default: initial,

    hover: backgroundFor(initial, scene.states.hover),

    active: backgroundFor(initial, scene.states.active),
  };

  const resolve = (state: State): ResolvedState => ({
    state,
    background: backgrounds[state],
    composite: over(backgrounds[state], backdrop),
  });

  return {
    backdrop,
    composition: "source-over-encoded-srgb",

    states: {
      default: resolve("default"),
      hover: resolve("hover"),
      active: resolve("active"),
    },
  };
}

/**
 * Returns the state that selects the complete foreground paint.
 *
 * preserve-default:
 * select once from default and reuse the final paint.
 *
 * recalculate:
 * select from each visible state's composite.
 */
export function foregroundState(visible: State, policy: TextPolicy): State {
  return policy === "preserve-default" ? "default" : visible;
}
