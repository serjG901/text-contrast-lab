import type { OpaqueSRGB } from "../../domain/colors/srgb";

import type { State } from "../../domain/scene/scene";

import type { TextBranch } from "../../domain/models/weighted-rgb";

import type { CSSStateResult } from "../color-execution/scene-runtime";

export interface PaletteObservation {
  readonly background: OpaqueSRGB;

  /**
   * Omitted when checking composition only.
   * In particular, JS does not imitate native contrast-color().
   */
  readonly foreground?: OpaqueSRGB;
  readonly branch?: TextBranch;
  readonly selectionState?: State;
}

export type CSSUnavailableStatus = Exclude<CSSStateResult["status"], "ok">;

export interface ObservationDifferences {
  readonly backgroundMaxChannelDifference: number;
  readonly foregroundMaxChannelDifference: number | null;

  readonly branchMatches: boolean | null;
  readonly selectionStateMatches: boolean | null;
}

export type PaletteObservationCheck =
  | {
      readonly status: "matches" | "differs";

      readonly tolerance: number;

      /**
       * Exact equality of the compared numerical coordinates,
       * independently of the diagnostic tolerance.
       */
      readonly exactCoordinatesMatch: boolean;

      readonly differences: ObservationDifferences;
    }
  | {
      readonly status: "unavailable";

      /**
       * Unavailability is never classified as a successful match,
       * even if both CSS paths have the same unavailable status.
       */
      readonly actual: CSSUnavailableStatus | null;
      readonly expected: CSSUnavailableStatus | null;
    };

function assertTolerance(value: number): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error("invalid-palette-diagnostic-tolerance");
  }
}

function maxChannelDifference(first: OpaqueSRGB, second: OpaqueSRGB): number {
  return Math.max(
    Math.abs(first.channels[0] - second.channels[0]),
    Math.abs(first.channels[1] - second.channels[1]),
    Math.abs(first.channels[2] - second.channels[2]),
  );
}

function compareAvailable(
  actual: Extract<CSSStateResult, { status: "ok" }>,
  expected: PaletteObservation,
  tolerance: number,
): PaletteObservationCheck {
  const backgroundDifference = maxChannelDifference(
    actual.background,
    expected.background,
  );

  const foregroundDifference =
    expected.foreground === undefined
      ? null
      : maxChannelDifference(actual.foreground, expected.foreground);

  const branchMatches =
    expected.branch === undefined ? null : actual.branch === expected.branch;

  const selectionStateMatches =
    expected.selectionState === undefined
      ? null
      : actual.selectionState === expected.selectionState;

  const coordinateMatch =
    backgroundDifference <= tolerance &&
    (foregroundDifference === null || foregroundDifference <= tolerance);

  const discreteMatch =
    branchMatches !== false && selectionStateMatches !== false;

  return {
    status: coordinateMatch && discreteMatch ? "matches" : "differs",

    tolerance,

    exactCoordinatesMatch:
      backgroundDifference === 0 &&
      (foregroundDifference === null || foregroundDifference === 0),

    differences: {
      backgroundMaxChannelDifference: backgroundDifference,
      foregroundMaxChannelDifference: foregroundDifference,
      branchMatches,
      selectionStateMatches,
    },
  };
}

/**
 * Compare two CSS execution paths.
 *
 * Matching unavailable statuses are not numerical agreement.
 * Both statuses are preserved for diagnosis.
 */
export function comparePaletteCSSStates(
  actual: CSSStateResult,
  expected: CSSStateResult,
  tolerance: number,
): PaletteObservationCheck {
  assertTolerance(tolerance);

  if (actual.status !== "ok" || expected.status !== "ok") {
    return {
      status: "unavailable",

      actual: actual.status === "ok" ? null : actual.status,

      expected: expected.status === "ok" ? null : expected.status,
    };
  }

  return compareAvailable(
    actual,
    {
      background: expected.background,
      foreground: expected.foreground,
      branch: expected.branch,
      selectionState: expected.selectionState,
    },
    tolerance,
  );
}

/**
 * Compare CSS with independently calculated expected data.
 *
 * The caller explicitly chooses the compared fields.
 * Supplying only background checks composition, not text selection.
 *
 * No reference value is substituted into CSS execution.
 */
export function comparePaletteReference(
  actual: CSSStateResult,
  expected: PaletteObservation,
  tolerance: number,
): PaletteObservationCheck {
  assertTolerance(tolerance);

  if (actual.status !== "ok") {
    return {
      status: "unavailable",
      actual: actual.status,
      expected: null,
    };
  }

  return compareAvailable(actual, expected, tolerance);
}
