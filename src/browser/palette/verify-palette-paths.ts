import { evaluateWeightedReference } from "../../domain/experiment/evaluate";

import type { WeightedReferenceResult } from "../../domain/experiment/evaluate";

import {
  createPaletteSnapshot,
  sceneForPaletteColor,
} from "../../domain/palette/palette-snapshot";

import type { PaletteSnapshot } from "../../domain/palette/palette-snapshot";

import { STATES } from "../../domain/scene/scene";

import type { State } from "../../domain/scene/scene";

import { executeExperiment } from "../color-execution/execute-experiment";

import type { CSSStateResult } from "../color-execution/scene-runtime";

import { evaluatePalette } from "./evaluate-palette";

import type { EvaluatedPalette, PaletteColumnId } from "./evaluate-palette";

import {
  comparePaletteCSSStates,
  comparePaletteReference,
} from "./palette-consistency";

import type {
  PaletteObservation,
  PaletteObservationCheck,
} from "./palette-consistency";

export interface PalettePathVerificationOptions {
  readonly signal: AbortSignal;

  /**
   * Explicit diagnostic tolerance in encoded sRGB coordinates.
   * Does not modify execution or model thresholds.
   */
  readonly tolerance: number;

  readonly onProgress?: (progress: PalettePathVerificationProgress) => void;
}

export interface PalettePathVerificationProgress {
  readonly phase: "batch" | "single-reference";

  /** Completed colors, not individual comparison checks. */
  readonly completed: number;
  readonly total: number;
}

export interface PalettePathCheck {
  readonly colorId: string;
  readonly column: PaletteColumnId;
  readonly state: State;

  readonly referenceScope: "composition-only" | "composition-and-text";

  readonly batch: CSSStateResult;
  readonly single: CSSStateResult;

  /**
   * Independently calculated numerical expectations.
   * Native text selection is deliberately absent.
   */
  readonly reference: PaletteObservation;

  readonly batchSingle: PaletteObservationCheck;
  readonly batchReference: PaletteObservationCheck;
  readonly singleReference: PaletteObservationCheck;
}

export interface PalettePathSummary {
  readonly matches: number;
  readonly differs: number;
  readonly unavailable: number;

  /**
   * Checks with compared coordinates that are not exactly equal,
   * including differences within the configured tolerance.
   */
  readonly nonExactCoordinates: number;

  readonly maxBackgroundChannelDifference: number;
  readonly maxForegroundChannelDifference: number;

  readonly branchMismatches: number;
  readonly selectionStateMismatches: number;
}

export interface PalettePathVerificationReport {
  readonly format: "text-contrast-lab/palette-path-verification";
  readonly version: 1;

  readonly implementation: "tcl-palette-path-verification";
  readonly implementationVersion: 1;

  readonly status: "completed";

  readonly tolerance: number;

  readonly snapshot: PaletteSnapshot;

  readonly batchRuntime: {
    readonly name: EvaluatedPalette["runtime"];
    readonly version: EvaluatedPalette["runtimeVersion"];
  };

  readonly environment: {
    readonly userAgent: string;
    readonly startedAt: string;
    readonly completedAt: string;
    readonly durationMilliseconds: number;
  };

  readonly checks: readonly PalettePathCheck[];

  readonly summary: {
    readonly batchSingle: PalettePathSummary;
    readonly batchReference: PalettePathSummary;
    readonly singleReference: PalettePathSummary;
  };
}

function assertActive(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new DOMException("Palette path verification aborted", "AbortError");
  }

  if (matchMedia("(forced-colors: active)").matches) {
    throw new Error("palette-verification-forced-colors");
  }
}

function assertTolerance(value: number): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error("invalid-palette-diagnostic-tolerance");
  }
}

/**
 * Yield between colors so cancellation and UI events can be handled.
 * Synchronous execution of one color is not interruptible.
 */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function referenceObservation(
  reference: WeightedReferenceResult,
  state: State,
  includeText: boolean,
): PaletteObservation {
  const background = reference.scene.states[state].composite;

  if (!includeText) {
    return { background };
  }

  const result = reference.states[state];

  return {
    background,
    foreground: result.foreground,
    branch: result.branch,
    selectionState: result.selectionState,
  };
}

function summarizeChecks(
  checks: readonly PaletteObservationCheck[],
): PalettePathSummary {
  let matches = 0;
  let differs = 0;
  let unavailable = 0;

  let nonExactCoordinates = 0;

  let maxBackgroundChannelDifference = 0;
  let maxForegroundChannelDifference = 0;

  let branchMismatches = 0;
  let selectionStateMismatches = 0;

  for (const check of checks) {
    if (check.status === "unavailable") {
      unavailable += 1;
      continue;
    }

    if (check.status === "matches") {
      matches += 1;
    } else {
      differs += 1;
    }

    if (!check.exactCoordinatesMatch) {
      nonExactCoordinates += 1;
    }

    const differences = check.differences;

    maxBackgroundChannelDifference = Math.max(
      maxBackgroundChannelDifference,
      differences.backgroundMaxChannelDifference,
    );

    if (differences.foregroundMaxChannelDifference !== null) {
      maxForegroundChannelDifference = Math.max(
        maxForegroundChannelDifference,
        differences.foregroundMaxChannelDifference,
      );
    }

    if (differences.branchMatches === false) {
      branchMismatches += 1;
    }

    if (differences.selectionStateMatches === false) {
      selectionStateMismatches += 1;
    }
  }

  return {
    matches,
    differs,
    unavailable,

    nonExactCoordinates,

    maxBackgroundChannelDifference,
    maxForegroundChannelDifference,

    branchMismatches,
    selectionStateMismatches,
  };
}

/**
 * Compare one accepted palette through:
 *
 * 1. parameterized batch CSS execution;
 * 2. concrete single-scene CSS execution;
 * 3. independent numerical JS reference.
 *
 * Returns a report only after complete verification.
 * Cancellation or a structural failure returns no partial report.
 *
 * This does not check physical pixels, actual transparent layer
 * compositing, standalone export or every browser/input.
 */
export async function verifyPalettePaths(
  input: PaletteSnapshot,
  options: PalettePathVerificationOptions,
): Promise<PalettePathVerificationReport> {
  assertTolerance(options.tolerance);
  assertActive(options.signal);

  const snapshot = createPaletteSnapshot(input.configuration, input.colors);

  const startedAt = new Date().toISOString();
  const startedTime = performance.now();

  const batch = await evaluatePalette(snapshot, {
    signal: options.signal,

    onProgress: (progress) => {
      options.onProgress?.({
        phase: "batch",
        completed: progress.completed,
        total: progress.total,
      });
    },
  });

  assertActive(options.signal);

  const batchRows = new Map(batch.rows.map((row) => [row.colorId, row]));

  if (
    batchRows.size !== batch.rows.length ||
    batchRows.size !== snapshot.colors.length
  ) {
    throw new Error("palette-verification-result-identities");
  }

  const configuration = snapshot.configuration;
  const checks: PalettePathCheck[] = [];

  options.onProgress?.({
    phase: "single-reference",
    completed: 0,
    total: snapshot.colors.length,
  });

  for (let index = 0; index < snapshot.colors.length; index += 1) {
    assertActive(options.signal);

    const color = snapshot.colors[index];

    const scene = sceneForPaletteColor(snapshot, color.id);

    const single = executeExperiment({
      scene,
      textPolicy: configuration.textPolicy,
      current: configuration.current,
      pinned: configuration.pinned,
    });

    /*
     * Calculate explicitly from original scene inputs.
     * Do not use CSS observations as reference inputs.
     *
     * executeExperiment() also computes its own reference for R1.
     * It is deliberately not used as this diagnostic's stored
     * expectation.
     */
    const currentReference = evaluateWeightedReference({
      scene,
      textPolicy: configuration.textPolicy,
      model: configuration.current.model,
      paints: configuration.current.paints,
    });

    const pinnedReference = configuration.pinned
      ? evaluateWeightedReference({
          scene,
          textPolicy: configuration.textPolicy,
          model: configuration.pinned.model,
          paints: configuration.pinned.paints,
        })
      : null;

    const batchRow = batchRows.get(color.id);

    if (!batchRow) {
      throw new Error("palette-verification-missing-row");
    }

    const singleColumns = new Map(
      single.columns.map((column) => [column.id, column]),
    );

    if (
      singleColumns.size !== single.columns.length ||
      singleColumns.size !== batch.columns.length
    ) {
      throw new Error("palette-verification-column-identities");
    }

    for (const column of batch.columns) {
      const singleColumn = singleColumns.get(column.id);
      const batchStates = batchRow.columns[column.id];

      if (!singleColumn || !batchStates) {
        throw new Error("palette-verification-missing-column");
      }

      const reference =
        column.id === "pinned" ? pinnedReference : currentReference;

      if (!reference) {
        throw new Error("palette-verification-missing-reference");
      }

      for (const state of STATES) {
        const batchState = batchStates[state];
        const singleState = singleColumn.states[state];

        if (!batchState || !singleState) {
          throw new Error("palette-verification-missing-state");
        }

        if (batchState.state !== state || singleState.state !== state) {
          throw new Error("palette-verification-state-identity");
        }

        const includeText = column.id !== "native";

        const expected = referenceObservation(reference, state, includeText);

        checks.push({
          colorId: color.id,
          column: column.id,
          state,

          referenceScope: includeText
            ? "composition-and-text"
            : "composition-only",

          batch: batchState,
          single: singleState,
          reference: expected,

          batchSingle: comparePaletteCSSStates(
            batchState,
            singleState,
            options.tolerance,
          ),

          batchReference: comparePaletteReference(
            batchState,
            expected,
            options.tolerance,
          ),

          singleReference: comparePaletteReference(
            singleState,
            expected,
            options.tolerance,
          ),
        });
      }
    }

    options.onProgress?.({
      phase: "single-reference",
      completed: index + 1,
      total: snapshot.colors.length,
    });

    await nextFrame();
  }

  assertActive(options.signal);

  return {
    format: "text-contrast-lab/palette-path-verification",
    version: 1,

    implementation: "tcl-palette-path-verification",
    implementationVersion: 1,

    status: "completed",

    tolerance: options.tolerance,

    snapshot,

    batchRuntime: {
      name: batch.runtime,
      version: batch.runtimeVersion,
    },

    environment: {
      userAgent: navigator.userAgent,
      startedAt,
      completedAt: new Date().toISOString(),
      durationMilliseconds: performance.now() - startedTime,
    },

    checks,

    summary: {
      batchSingle: summarizeChecks(checks.map((check) => check.batchSingle)),

      batchReference: summarizeChecks(
        checks.map((check) => check.batchReference),
      ),

      singleReference: summarizeChecks(
        checks.map((check) => check.singleReference),
      ),
    },
  };
}
