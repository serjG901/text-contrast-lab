import { describe, expect, it } from "vitest";

import { opaque } from "../colors/srgb";

import {
  assertWeightedModel,
  copyWeightedModel,
  originalModel,
  selectWeighted,
} from "./weighted-rgb";

import type { WeightedRGBModel } from "./weighted-rgb";

describe("weighted RGB model", () => {
  it("selects light text for the original blue example", () => {
    const background = opaque([32 / 255, 128 / 255, 223 / 255]);

    expect(selectWeighted(background, originalModel()).branch).toBe("light");
  });

  it("selects dark at an exact controlled threshold", () => {
    const model: WeightedRGBModel = {
      ...originalModel(),
      weights: [1, 0, 0],
      threshold: 0.5,
    };

    const result = selectWeighted(opaque([0.5, 0, 0]), model);

    expect(result.score).toBe(0.5);
    expect(result.thresholdOffset).toBe(0);
    expect(result.branch).toBe("dark");
  });

  it("preserves the score under common weight scaling", () => {
    const base = originalModel();

    const scaled: WeightedRGBModel = {
      ...base,
      weights: [10, 16, 4],
    };

    const background = opaque([0.2, 0.6, 0.8]);

    expect(selectWeighted(background, scaled).score).toBeCloseTo(
      selectWeighted(background, base).score,
      14,
    );
  });

  it("treats enabled exponent one as linear mode", () => {
    const linear = originalModel();

    const powered: WeightedRGBModel = {
      ...linear,
      power: {
        enabled: true,
        exponent: 1,
      },
    };

    const background = opaque([0.2, 0.6, 0.8]);

    expect(selectWeighted(background, powered).score).toBe(
      selectWeighted(background, linear).score,
    );
  });

  it("does not decrease the score when a channel increases", () => {
    const model: WeightedRGBModel = {
      ...originalModel(),
      power: {
        enabled: true,
        exponent: 2.4,
      },
    };

    const lower = selectWeighted(opaque([0.2, 0.3, 0.4]), model);

    const higher = selectWeighted(opaque([0.2, 0.5, 0.4]), model);

    expect(higher.score).toBeGreaterThanOrEqual(lower.score);
  });

  it("preserves the score when channels and weights are permuted together", () => {
    const model = originalModel();

    const permuted: WeightedRGBModel = {
      ...model,
      weights: [model.weights[2], model.weights[0], model.weights[1]],
    };

    expect(selectWeighted(opaque([0.8, 0.2, 0.6]), permuted).score).toBeCloseTo(
      selectWeighted(opaque([0.2, 0.6, 0.8]), model).score,
      14,
    );
  });

  it("handles threshold zero", () => {
    const model: WeightedRGBModel = {
      ...originalModel(),
      threshold: 0,
    };

    expect(selectWeighted(opaque([0, 0, 0]), model).branch).toBe("dark");
  });

  it("handles threshold one", () => {
    const model: WeightedRGBModel = {
      ...originalModel(),
      threshold: 1,
    };

    expect(selectWeighted(opaque([0.99, 0.99, 0.99]), model).branch).toBe(
      "light",
    );

    expect(selectWeighted(opaque([1, 1, 1]), model).branch).toBe("dark");
  });

  it("rejects zero weights", () => {
    expect(() =>
      assertWeightedModel({
        ...originalModel(),
        weights: [0, 0, 0],
      }),
    ).toThrow("zero-weights");
  });

  it("returns an independent model copy", () => {
    const source = originalModel();
    const copy = copyWeightedModel(source);

    expect(copy).toEqual(source);
    expect(copy).not.toBe(source);
    expect(copy.weights).not.toBe(source.weights);
    expect(copy.power).not.toBe(source.power);
  });
});
