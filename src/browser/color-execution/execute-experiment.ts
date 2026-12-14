import type { OpaqueSRGB } from "../../domain/colors/srgb";

import { copyWeightedModel } from "../../domain/models/weighted-rgb";

import type { WeightedRGBModel } from "../../domain/models/weighted-rgb";

import {
  copyTextPaints,
  evaluateWeightedReference,
} from "../../domain/experiment/evaluate";

import type {
  TextPaints,
  WeightedReferenceResult,
} from "../../domain/experiment/evaluate";

import { STATES } from "../../domain/scene/scene";

import type {
  ResolvedScene,
  Scene,
  State,
  TextPolicy,
} from "../../domain/scene/scene";

import { executeNativeScene } from "./native-scene";

import { executeWeightedScene } from "./weighted-scene";

import type { CSSSceneExecution, CSSStateResult } from "./scene-runtime";

import type { SceneCSS } from "../../exporters/css/scene-css";

export type ColumnId = "native" | "current" | "pinned";

export interface WeightedVariant {
  readonly model: WeightedRGBModel;
  readonly paints: TextPaints;
}

export interface ExperimentInput {
  readonly scene: Scene;
  readonly textPolicy: TextPolicy;

  readonly current: WeightedVariant;
  readonly pinned: WeightedVariant | null;
}

export interface ReferenceDifference {
  readonly state: State;

  readonly status: "compared";

  /**
   * Maximum absolute difference in encoded sRGB coordinates.
   * Not Delta E and not a perceptual distance.
   */
  readonly backgroundMaxChannelDifference: number;
  readonly foregroundMaxChannelDifference: number;

  readonly branchMatches: boolean;
}

export interface ReferenceUnavailable {
  readonly state: State;
  readonly status: "css-unavailable";
}

export interface ExecutedColumn {
  readonly id: ColumnId;

  readonly method: "browser-contrast-color" | "weighted-rgb";

  /**
   * Null for the unmodified native column.
   */
  readonly configuration: WeightedVariant | null;

  readonly scenarios: Readonly<Record<State, SceneCSS>>;
  readonly states: Readonly<Record<State, CSSStateResult>>;

  /**
   * Never substituted for unavailable CSS results.
   */
  readonly reference: WeightedReferenceResult | null;

  /**
   * Null for native selection: we do not simulate native
   * contrast-color() as a JS reference under its name.
   */
  readonly referenceDifferences: Readonly<
    Record<State, ReferenceDifference | ReferenceUnavailable>
  > | null;
}

export interface ExecutedExperiment {
  readonly version: 2;

  /**
   * Independent numerical scene.
   *
   * CSS-result backgrounds are stored separately in
   * columns[].states[].background.
   */
  readonly referenceScene: ResolvedScene;

  readonly textPolicy: TextPolicy;
  readonly columns: readonly ExecutedColumn[];
}

export function copyVariant(variant: WeightedVariant): WeightedVariant {
  return {
    model: copyWeightedModel(variant.model),
    paints: copyTextPaints(variant.paints),
  };
}

function maxChannelDifference(first: OpaqueSRGB, second: OpaqueSRGB): number {
  return Math.max(
    ...first.channels.map((channel, index) =>
      Math.abs(channel - second.channels[index]),
    ),
  );
}

function compareReference(
  css: CSSSceneExecution,
  reference: WeightedReferenceResult,
): Readonly<Record<State, ReferenceDifference | ReferenceUnavailable>> {
  const differences = {} as Record<
    State,
    ReferenceDifference | ReferenceUnavailable
  >;

  for (const state of STATES) {
    const actual = css.states[state];

    if (actual.status !== "ok") {
      differences[state] = {
        state,
        status: "css-unavailable",
      };

      continue;
    }

    differences[state] = {
      state,
      status: "compared",

      backgroundMaxChannelDifference: maxChannelDifference(
        actual.background,
        reference.scene.states[state].composite,
      ),

      foregroundMaxChannelDifference: maxChannelDifference(
        actual.foreground,
        reference.states[state].foreground,
      ),

      branchMatches: actual.branch === reference.states[state].branch,
    };
  }

  return differences;
}

function executeVariant(
  id: "current" | "pinned",
  configuration: WeightedVariant,
  sourceScene: Scene,
  policy: TextPolicy,
): ExecutedColumn {
  const css = executeWeightedScene(
    sourceScene,
    configuration.model,
    configuration.paints,
    policy,
  );

  const reference = evaluateWeightedReference({
    scene: sourceScene,
    model: configuration.model,
    paints: configuration.paints,
    textPolicy: policy,
  });

  return {
    id,
    method: "weighted-rgb",

    configuration,

    scenarios: css.scenarios,
    states: css.states,

    reference,
    referenceDifferences: compareReference(css, reference),
  };
}

/**
 * Common execution of one scene.
 *
 * CSS receives original scene data and performs its own
 * state preparation and composition.
 *
 * The JS reference is independent and does not supply
 * computed colors to the CSS path.
 */
export function executeExperiment(input: ExperimentInput): ExecutedExperiment {
  /*
   * Capture one input snapshot before executing any path.
   */
  const sourceScene = structuredClone(input.scene);

  const current = copyVariant(input.current);

  const pinned = input.pinned ? copyVariant(input.pinned) : null;

  const currentColumn = executeVariant(
    "current",
    current,
    sourceScene,
    input.textPolicy,
  );

  const native = executeNativeScene(sourceScene, input.textPolicy);

  const columns: ExecutedColumn[] = [
    {
      id: "native",
      method: "browser-contrast-color",

      configuration: null,

      scenarios: native.scenarios,
      states: native.states,

      reference: null,
      referenceDifferences: null,
    },

    currentColumn,
  ];

  if (pinned) {
    columns.push(
      executeVariant("pinned", pinned, sourceScene, input.textPolicy),
    );
  }

  /*
   * The current variant always has an independent JS reference.
   */
  const reference = currentColumn.reference;

  if (reference === null) {
    throw new Error("Current model reference is missing");
  }

  return {
    version: 2,

    referenceScene: reference.scene,
    textPolicy: input.textPolicy,

    columns,
  };
}
