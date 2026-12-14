import { requireOpaque } from "../colors/srgb";

import type { OpaqueSRGB } from "../colors/srgb";

export type TextBranch = "light" | "dark";

export interface WeightedRGBModel {
  readonly kind: "weighted-rgb";
  readonly version: 1;

  readonly weights: readonly [red: number, green: number, blue: number];

  readonly threshold: number;

  readonly power: {
    readonly enabled: boolean;
    readonly exponent: number;
  };
}

export interface WeightedSelection {
  readonly branch: TextBranch;
  readonly score: number;

  /**
   * Signed mathematical distance, not a readability score.
   */
  readonly thresholdOffset: number;
}

export type ModelErrorCode =
  | "invalid-model"
  | "invalid-weights"
  | "zero-weights"
  | "invalid-threshold"
  | "invalid-power";

export class ModelError extends Error {
  constructor(public readonly code: ModelErrorCode) {
    super(code);
    this.name = "ModelError";
  }
}

/**
 * Returns a new independent preset.
 */
export function originalModel(): WeightedRGBModel {
  return {
    kind: "weighted-rgb",
    version: 1,

    weights: [1, 1.6, 0.4],
    threshold: 0.5,

    power: {
      enabled: false,
      exponent: 2.4,
    },
  };
}

export function assertWeightedModel(model: WeightedRGBModel): void {
  if (model.kind !== "weighted-rgb" || model.version !== 1) {
    throw new ModelError("invalid-model");
  }

  if (
    !Array.isArray(model.weights) ||
    model.weights.length !== 3 ||
    !model.weights.every(
      (weight) => Number.isFinite(weight) && weight >= 0 && weight <= 100,
    )
  ) {
    throw new ModelError("invalid-weights");
  }

  if (model.weights.every((weight) => weight === 0)) {
    throw new ModelError("zero-weights");
  }

  if (
    !Number.isFinite(model.threshold) ||
    model.threshold < 0 ||
    model.threshold > 1
  ) {
    throw new ModelError("invalid-threshold");
  }

  if (
    typeof model.power?.enabled !== "boolean" ||
    !Number.isFinite(model.power.exponent) ||
    model.power.exponent < 0.2 ||
    model.power.exponent > 5
  ) {
    throw new ModelError("invalid-power");
  }
}

export function copyWeightedModel(model: WeightedRGBModel): WeightedRGBModel {
  assertWeightedModel(model);

  return {
    kind: model.kind,
    version: model.version,

    weights: [model.weights[0], model.weights[1], model.weights[2]],

    threshold: model.threshold,

    power: {
      enabled: model.power.enabled,
      exponent: model.power.exponent,
    },
  };
}

/**
 * Mathematical reference implementation.
 *
 * Input is an opaque, in-gamut sRGB color with coordinates 0–1.
 * There is no hidden rounding, clamping or threshold epsilon.
 */
export function selectWeighted(
  background: OpaqueSRGB,
  model: WeightedRGBModel,
): WeightedSelection {
  const color = requireOpaque(background);
  assertWeightedModel(model);

  const exponent = model.power.enabled ? model.power.exponent : 1;

  const denominator = model.weights.reduce((sum, weight) => sum + weight, 0);

  const numerator = color.channels.reduce(
    (sum, channel, index) => sum + model.weights[index] * channel ** exponent,
    0,
  );

  const score = numerator / denominator;

  return {
    branch: score < model.threshold ? "light" : "dark",
    score,
    thresholdOffset: score - model.threshold,
  };
}
