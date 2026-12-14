import { describe, expect, it } from "vitest";

import { opaque, parseHex, srgb } from "../colors/srgb";

import { originalModel } from "../models/weighted-rgb";

import type { Scene } from "../scene/scene";

import { defaultTextPaints, evaluateWeightedReference } from "./evaluate";

function changingScene(): Scene {
  return {
    backdrop: opaque([1, 1, 1]),

    background: parseHex("#000000"),

    states: {
      hover: {
        kind: "color",
        input: parseHex("#ffffff"),
      },

      active: {
        kind: "color",
        input: parseHex("#2080df"),
      },
    },
  };
}

describe("weighted reference experiment", () => {
  it("identifies JS reference execution", () => {
    const result = evaluateWeightedReference({
      scene: changingScene(),
      model: originalModel(),
      paints: defaultTextPaints(),
      textPolicy: "preserve-default",
    });

    expect(result.execution).toBe("js-reference");
  });

  it("preserves the complete default foreground", () => {
    const result = evaluateWeightedReference({
      scene: changingScene(),
      model: originalModel(),

      paints: {
        light: opaque([0.94, 0.94, 0.94]),
        dark: opaque([0.08, 0.08, 0.08]),
      },

      textPolicy: "preserve-default",
    });

    expect(result.states.default.branch).toBe("light");
    expect(result.states.hover.selectionState).toBe("default");
    expect(result.states.active.selectionState).toBe("default");

    expect(result.states.hover.foreground).toEqual(
      result.states.default.foreground,
    );

    expect(result.states.active.foreground).toEqual(
      result.states.default.foreground,
    );
  });

  it("can recalculate for each state", () => {
    const result = evaluateWeightedReference({
      scene: changingScene(),
      model: originalModel(),
      paints: defaultTextPaints(),
      textPolicy: "recalculate",
    });

    expect(result.states.default.branch).toBe("light");
    expect(result.states.hover.branch).toBe("dark");
    expect(result.states.hover.selectionState).toBe("hover");
  });

  it("updates metrics while keeping the foreground fixed", () => {
    const result = evaluateWeightedReference({
      scene: changingScene(),
      model: originalModel(),
      paints: defaultTextPaints(),
      textPolicy: "preserve-default",
    });

    expect(result.states.default.metrics.wcag2.ratio).toBeCloseTo(21, 12);

    expect(result.states.hover.metrics.wcag2.ratio).toBe(1);
  });

  it("selects using the composite, not hidden source RGB", () => {
    const scene: Scene = {
      backdrop: opaque([1, 1, 1]),

      background: {
        notation: "transparent black",
        color: srgb([0, 0, 0], 0),
      },

      states: {
        hover: { kind: "default" },
        active: { kind: "default" },
      },
    };

    const result = evaluateWeightedReference({
      scene,
      model: originalModel(),
      paints: defaultTextPaints(),
      textPolicy: "recalculate",
    });

    expect(result.scene.states.default.composite.channels).toEqual([1, 1, 1]);

    expect(result.states.default.branch).toBe("dark");
  });

  it("responds to a different concrete backdrop", () => {
    const base: Scene = {
      backdrop: opaque([1, 1, 1]),

      background: {
        notation: "transparent black",
        color: srgb([0, 0, 0], 0),
      },

      states: {
        hover: { kind: "default" },
        active: { kind: "default" },
      },
    };

    const evaluate = (scene: Scene) =>
      evaluateWeightedReference({
        scene,
        model: originalModel(),
        paints: defaultTextPaints(),
        textPolicy: "recalculate",
      });

    expect(evaluate(base).states.default.branch).toBe("dark");

    expect(
      evaluate({
        ...base,
        backdrop: opaque([0, 0, 0]),
      }).states.default.branch,
    ).toBe("light");
  });

  it("does not mutate its inputs", () => {
    const input = {
      scene: changingScene(),
      model: originalModel(),
      paints: defaultTextPaints(),
      textPolicy: "preserve-default" as const,
    };

    const before = structuredClone(input);

    evaluateWeightedReference(input);

    expect(input).toEqual(before);
  });

  it("returns independent model and paint data", () => {
    const input = {
      scene: changingScene(),
      model: originalModel(),
      paints: defaultTextPaints(),
      textPolicy: "recalculate" as const,
    };

    const result = evaluateWeightedReference(input);

    expect(result.model).not.toBe(input.model);
    expect(result.model.weights).not.toBe(input.model.weights);
    expect(result.paints.light).not.toBe(input.paints.light);
  });
});
