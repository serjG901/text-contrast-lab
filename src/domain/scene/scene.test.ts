import { describe, expect, it } from "vitest";

import { opaque, parseHex, srgb } from "../colors/srgb";

import { foregroundState, resolveScene } from "./scene";

import type { Scene } from "./scene";

function initialScene(): Scene {
  return {
    backdrop: opaque([1, 1, 1]),

    background: {
      notation: "blue at 50% alpha",
      color: srgb([0, 0, 1], 0.5),
    },

    states: {
      hover: {
        kind: "shade",
        amount: -0.2,
      },

      active: {
        kind: "color",
        input: parseHex("#ff0000"),
      },
    },
  };
}

describe("two-layer scene", () => {
  it("composes the component background over its backdrop", () => {
    const result = resolveScene(initialScene());

    expect(result.backdrop.channels).toEqual([1, 1, 1]);

    expect(result.states.default.composite.channels).toEqual([0.5, 0.5, 1]);

    expect(result.composition).toBe("source-over-encoded-srgb");
  });

  it("uses the explicitly supplied backdrop", () => {
    const result = resolveScene({
      ...initialScene(),
      backdrop: opaque([0, 0, 0]),
    });

    expect(result.states.default.composite.channels).toEqual([0, 0, 0.5]);
  });

  it("modifies the source before composition", () => {
    const result = resolveScene(initialScene());
    const hover = result.states.hover;

    expect(hover.background.alpha).toBe(0.5);

    expect(hover.background.channels[2]).toBeCloseTo(0.8, 14);

    expect(hover.composite.channels[2]).toBeCloseTo(0.9, 14);
  });

  it("derives hover and active independently from default", () => {
    const result = resolveScene({
      ...initialScene(),

      background: {
        notation: "opaque white",
        color: srgb([1, 1, 1]),
      },

      states: {
        hover: {
          kind: "shade",
          amount: -0.2,
        },

        active: {
          kind: "shade",
          amount: -0.5,
        },
      },
    });

    expect(result.states.hover.background.channels[0]).toBeCloseTo(0.8, 14);

    /*
     * Active is 50% of default white.
     * It is not 50% of the already modified hover color.
     */
    expect(result.states.active.background.channels[0]).toBeCloseTo(0.5, 14);
  });

  it("supports an unrelated state color with its own alpha", () => {
    const result = resolveScene({
      ...initialScene(),

      states: {
        hover: { kind: "default" },

        active: {
          kind: "color",

          input: {
            notation: "red at 25% alpha",
            color: srgb([1, 0, 0], 0.25),
          },
        },
      },
    });

    expect(result.states.active.background.channels).toEqual([1, 0, 0]);

    expect(result.states.active.background.alpha).toBe(0.25);

    expect(result.states.active.composite.channels).toEqual([1, 0.75, 0.75]);
  });

  it("reuses default when requested", () => {
    const result = resolveScene({
      ...initialScene(),

      states: {
        hover: { kind: "default" },
        active: { kind: "default" },
      },
    });

    expect(result.states.hover.background).toEqual(
      result.states.default.background,
    );

    expect(result.states.active.composite).toEqual(
      result.states.default.composite,
    );
  });

  it("preserves hidden source coordinates at zero alpha", () => {
    const result = resolveScene({
      ...initialScene(),

      background: {
        notation: "transparent blue",
        color: srgb([0, 0, 1], 0),
      },
    });

    expect(result.states.default.background.channels).toEqual([0, 0, 1]);

    expect(result.states.default.background.alpha).toBe(0);

    expect(result.states.default.composite).toEqual(result.backdrop);
  });

  it("uses the source directly at full alpha", () => {
    const result = resolveScene({
      ...initialScene(),

      background: {
        notation: "opaque color",
        color: srgb([0.2, 0.4, 0.6], 1),
      },
    });

    expect(result.states.default.composite.channels).toEqual([0.2, 0.4, 0.6]);
  });

  it("does not mutate the input", () => {
    const input = initialScene();
    const before = structuredClone(input);

    resolveScene(input);

    expect(input).toEqual(before);
  });

  it("does not retain the backdrop coordinate array", () => {
    const input = initialScene();
    const result = resolveScene(input);

    expect(result.backdrop).not.toBe(input.backdrop);

    expect(result.backdrop.channels).not.toBe(input.backdrop.channels);
  });

  it("produces the same result for the same data", () => {
    const input = initialScene();

    expect(resolveScene(input)).toEqual(resolveScene(structuredClone(input)));
  });
});

describe("foreground state policy", () => {
  it("selects from default when preserving the foreground", () => {
    expect(foregroundState("hover", "preserve-default")).toBe("default");

    expect(foregroundState("active", "preserve-default")).toBe("default");
  });

  it("selects from the visible state when recalculating", () => {
    expect(foregroundState("hover", "recalculate")).toBe("hover");

    expect(foregroundState("active", "recalculate")).toBe("active");
  });
});
