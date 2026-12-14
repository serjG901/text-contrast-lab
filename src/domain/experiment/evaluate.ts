import { opaque, requireOpaque } from "../colors/srgb";

import type { OpaqueSRGB } from "../colors/srgb";

import { foregroundState, resolveScene, STATES } from "../scene/scene";

import type { ResolvedScene, Scene, State, TextPolicy } from "../scene/scene";

import { copyWeightedModel, selectWeighted } from "../models/weighted-rgb";

import type {
  TextBranch,
  WeightedRGBModel,
  WeightedSelection,
} from "../models/weighted-rgb";

import { evaluateWCAG2 } from "../metrics/wcag2";

import type { WCAG2Result } from "../metrics/wcag2";

export interface TextPaints {
  readonly light: OpaqueSRGB;
  readonly dark: OpaqueSRGB;
}

export interface WeightedExperiment {
  readonly scene: Scene;
  readonly model: WeightedRGBModel;
  readonly paints: TextPaints;
  readonly textPolicy: TextPolicy;
}

export interface ReferenceStateResult {
  readonly state: State;

  /**
   * A fixed foreground can originate from default even
   * while another background state is displayed.
   */
  readonly selectionState: State;

  readonly branch: TextBranch;
  readonly foreground: OpaqueSRGB;

  readonly selection: WeightedSelection;

  readonly metrics: {
    readonly wcag2: WCAG2Result;
  };
}

export interface WeightedReferenceResult {
  readonly execution: "js-reference";
  readonly implementationVersion: 1;

  readonly model: WeightedRGBModel;
  readonly paints: TextPaints;
  readonly textPolicy: TextPolicy;

  readonly scene: ResolvedScene;

  readonly states: Readonly<Record<State, ReferenceStateResult>>;
}

export function defaultTextPaints(): TextPaints {
  return {
    light: opaque([1, 1, 1]),
    dark: opaque([0, 0, 0]),
  };
}

export function copyTextPaints(paints: TextPaints): TextPaints {
  return {
    light: requireOpaque(paints.light),
    dark: requireOpaque(paints.dark),
  };
}

/**
 * Picks the configured paint without assuming pure black or white.
 *
 * No extra automatic softening is performed here.
 * Custom light/dark paints are already the final configured colors.
 */
export function paintForBranch(
  branch: TextBranch,
  paints: TextPaints,
): OpaqueSRGB {
  return requireOpaque(paints[branch]);
}

/**
 * Pure mathematical reference calculation.
 *
 * It must not be presented as successful CSS execution.
 * Browser execution will produce its own result and metrics.
 */
export function evaluateWeightedReference(
  input: WeightedExperiment,
): WeightedReferenceResult {
  const model = copyWeightedModel(input.model);
  const paints = copyTextPaints(input.paints);
  const scene = resolveScene(input.scene);

  const selections = {
    default: selectWeighted(scene.states.default.composite, model),

    hover: selectWeighted(scene.states.hover.composite, model),

    active: selectWeighted(scene.states.active.composite, model),
  };

  const states = {} as Record<State, ReferenceStateResult>;

  for (const state of STATES) {
    const sourceState = foregroundState(state, input.textPolicy);

    const selection = selections[sourceState];

    const foreground = paintForBranch(selection.branch, paints);

    states[state] = {
      state,
      selectionState: sourceState,

      branch: selection.branch,
      foreground,

      selection: { ...selection },

      metrics: {
        wcag2: evaluateWCAG2({
          background: scene.states[state].composite,
          foreground,
        }),
      },
    };
  }

  return {
    execution: "js-reference",
    implementationVersion: 1,

    model,
    paints,
    textPolicy: input.textPolicy,

    scene,
    states,
  };
}
