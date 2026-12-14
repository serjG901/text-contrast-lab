import { describe, expect, it } from "vitest";

import { opaque } from "../../domain/colors/srgb";

import { evaluateWCAG2 } from "../../domain/metrics/wcag2";

import type { CSSStateResult } from "../color-execution/scene-runtime";

import {
  comparePaletteCSSStates,
  comparePaletteReference,
} from "./palette-consistency";

function success(
  backgroundChannel = 0.25,
  foregroundChannel = 1,
): Extract<CSSStateResult, { status: "ok" }> {
  const background = opaque([
    backgroundChannel,
    backgroundChannel,
    backgroundChannel,
  ]);

  const foreground = opaque([
    foregroundChannel,
    foregroundChannel,
    foregroundChannel,
  ]);

  return {
    status: "ok",
    source: "css",

    state: "hover",
    selectionState: "default",

    branch: "light",

    background,
    foreground,

    serialized: "fixture",

    observed: {
      background: "fixture-background",
      branch: "fixture-branch",
      foreground: "fixture-foreground",
    },

    metrics: {
      wcag2: evaluateWCAG2({
        background,
        foreground,
      }),
    },
  };
}

function unsupported(): CSSStateResult {
  return {
    status: "unsupported",

    state: "hover",
    selectionState: "default",

    serialized: [],
  };
}

describe("palette CSS-path consistency", () => {
  it("recognizes exact agreement", () => {
    const result = comparePaletteCSSStates(success(), success(), 0);

    expect(result).toEqual({
      status: "matches",
      tolerance: 0,
      exactCoordinatesMatch: true,

      differences: {
        backgroundMaxChannelDifference: 0,
        foregroundMaxChannelDifference: 0,
        branchMatches: true,
        selectionStateMatches: true,
      },
    });
  });

  it("retains the numerical difference within an explicit tolerance", () => {
    const actual = success(0.250001);
    const expected = success(0.25);

    const result = comparePaletteCSSStates(actual, expected, 0.00001);

    expect(result.status).toBe("matches");

    if (result.status === "unavailable") {
      throw new Error("Expected compared observations");
    }

    expect(result.exactCoordinatesMatch).toBe(false);

    expect(result.differences.backgroundMaxChannelDifference).toBeGreaterThan(
      0,
    );
  });

  it("does not hide a difference when tolerance is zero", () => {
    expect(
      comparePaletteCSSStates(success(0.250001), success(0.25), 0).status,
    ).toBe("differs");
  });

  it("compares foreground independently of background", () => {
    const result = comparePaletteCSSStates(
      success(0.25, 0.9),
      success(0.25, 1),
      0,
    );

    expect(result.status).toBe("differs");

    if (result.status === "unavailable") {
      throw new Error("Expected compared observations");
    }

    expect(result.differences.backgroundMaxChannelDifference).toBe(0);

    expect(result.differences.foregroundMaxChannelDifference).toBeGreaterThan(
      0,
    );
  });

  it("never tolerates a branch mismatch", () => {
    const actual = success();

    const result = comparePaletteCSSStates(
      actual,
      {
        ...actual,
        branch: "dark",
      },
      1,
    );

    expect(result.status).toBe("differs");

    if (result.status === "unavailable") {
      throw new Error("Expected compared observations");
    }

    expect(result.exactCoordinatesMatch).toBe(true);
    expect(result.differences.branchMatches).toBe(false);
  });

  it("detects the wrong text-selection state", () => {
    const actual = success();

    const result = comparePaletteCSSStates(
      actual,
      {
        ...actual,
        selectionState: "hover",
      },
      0,
    );

    expect(result.status).toBe("differs");

    if (result.status === "unavailable") {
      throw new Error("Expected compared observations");
    }

    expect(result.differences.selectionStateMatches).toBe(false);
  });

  it("does not call two unsupported paths a match", () => {
    expect(comparePaletteCSSStates(unsupported(), unsupported(), 0)).toEqual({
      status: "unavailable",
      actual: "unsupported",
      expected: "unsupported",
    });
  });

  it("preserves one-sided unavailability", () => {
    expect(comparePaletteCSSStates(success(), unsupported(), 0)).toEqual({
      status: "unavailable",
      actual: null,
      expected: "unsupported",
    });

    expect(comparePaletteCSSStates(unsupported(), success(), 0)).toEqual({
      status: "unavailable",
      actual: "unsupported",
      expected: null,
    });
  });
});

describe("palette reference comparison", () => {
  it("can compare composition without claiming native text agreement", () => {
    const actual = success();

    const result = comparePaletteReference(
      actual,
      {
        background: actual.background,
      },
      0,
    );

    expect(result).toEqual({
      status: "matches",
      tolerance: 0,
      exactCoordinatesMatch: true,

      differences: {
        backgroundMaxChannelDifference: 0,
        foregroundMaxChannelDifference: null,
        branchMatches: null,
        selectionStateMatches: null,
      },
    });
  });

  it("compares all weighted-reference fields when supplied", () => {
    const actual = success();

    const result = comparePaletteReference(
      actual,
      {
        background: actual.background,
        foreground: actual.foreground,
        branch: actual.branch,
        selectionState: actual.selectionState,
      },
      0,
    );

    expect(result.status).toBe("matches");

    if (result.status === "unavailable") {
      throw new Error("Expected compared observations");
    }

    expect(result.differences.branchMatches).toBe(true);
    expect(result.differences.selectionStateMatches).toBe(true);
  });

  it("does not replace unavailable CSS with reference data", () => {
    expect(
      comparePaletteReference(
        unsupported(),
        {
          background: opaque([0, 0, 0]),
          foreground: opaque([1, 1, 1]),
          branch: "light",
          selectionState: "default",
        },
        0,
      ),
    ).toEqual({
      status: "unavailable",
      actual: "unsupported",
      expected: null,
    });
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, 1.01])(
    "rejects an invalid tolerance: %s",
    (tolerance) => {
      expect(() =>
        comparePaletteCSSStates(success(), success(), tolerance),
      ).toThrow("invalid-palette-diagnostic-tolerance");

      expect(() =>
        comparePaletteReference(
          success(),
          { background: opaque([0, 0, 0]) },
          tolerance,
        ),
      ).toThrow("invalid-palette-diagnostic-tolerance");
    },
  );

  it("does not mutate observations", () => {
    const actual = success();
    const expected = success(0.3, 0.9);

    const before = structuredClone({
      actual,
      expected,
    });

    comparePaletteCSSStates(actual, expected, 0.01);

    expect({ actual, expected }).toEqual(before);
  });
});
