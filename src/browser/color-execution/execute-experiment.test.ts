import { describe, expect, it } from "vitest";

import { opaque } from "../../domain/colors/srgb";

import { originalModel } from "../../domain/models/weighted-rgb";

import { defaultTextPaints } from "../../domain/experiment/evaluate";

import { copyVariant } from "./execute-experiment";

import type { WeightedVariant } from "./execute-experiment";

describe("weighted variant snapshot", () => {
  it("copies both model and paints", () => {
    const source: WeightedVariant = {
      model: originalModel(),
      paints: {
        light: opaque([0.94, 0.94, 0.94]),
        dark: opaque([0.08, 0.08, 0.08]),
      },
    };

    const snapshot = copyVariant(source);

    expect(snapshot).toEqual(source);

    expect(snapshot).not.toBe(source);

    expect(snapshot.model).not.toBe(source.model);
    expect(snapshot.model.weights).not.toBe(source.model.weights);
    expect(snapshot.model.power).not.toBe(source.model.power);

    expect(snapshot.paints).not.toBe(source.paints);

    expect(snapshot.paints.light).not.toBe(source.paints.light);

    expect(snapshot.paints.light.channels).not.toBe(
      source.paints.light.channels,
    );
  });

  it("creates independent successive snapshots", () => {
    const source: WeightedVariant = {
      model: originalModel(),
      paints: defaultTextPaints(),
    };

    const first = copyVariant(source);
    const second = copyVariant(source);

    expect(first).toEqual(second);

    expect(first.model).not.toBe(second.model);
    expect(first.paints).not.toBe(second.paints);
  });

  it("rejects an invalid model before execution", () => {
    expect(() =>
      copyVariant({
        model: {
          ...originalModel(),
          weights: [0, 0, 0],
        },

        paints: defaultTextPaints(),
      }),
    ).toThrow("zero-weights");
  });
});
