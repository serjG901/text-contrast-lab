import { copyColor, requireOpaque } from "../../domain/colors/srgb";

import type { ColorInput, OpaqueSRGB, SRGB } from "../../domain/colors/srgb";

import {
  foregroundState,
  resolveScene,
  STATES,
} from "../../domain/scene/scene";

import type { Scene, State, TextPolicy } from "../../domain/scene/scene";

import type { TextBranch } from "../../domain/models/weighted-rgb";

import {
  createPaletteSnapshot,
  sceneForPaletteColor,
} from "../../domain/palette/palette-snapshot";

import { paletteAnalysisRows } from "../../browser/palette/palette-analysis";

import type {
  EvaluatedPalette,
  PaletteColumnId,
} from "../../browser/palette/evaluate-palette";

import type {
  CSSFailureStatus,
  CSSStateResult,
} from "../../browser/color-execution/scene-runtime";

import { createPaletteExportNames } from "./export-names";

import type {
  ExportNameDependencies,
  ExportNameDiagnostic,
  ExportNameInput,
  PaletteExportName,
} from "./export-names";

export interface PaletteValuesOptions {
  readonly source: PaletteColumnId;

  /** No implicit inclusion of service samples. */
  readonly includeReferences: boolean;

  /**
   * Overrides indexed by local color id.
   * May contain keys for excluded reference rows.
   * Unknown color ids are rejected.
   */
  readonly exportKeys?: ReadonlyMap<string, string>;
}

export type PaletteValueText =
  | {
      readonly status: "ok";
      readonly source: "css";

      readonly color: OpaqueSRGB;
      readonly branch: TextBranch;

      /**
       * CSS-observed composite for explaining the conditions
       * of the fixed text value. Not a replacement background.
       */
      readonly observedComposite: OpaqueSRGB;
    }
  | {
      readonly status: CSSFailureStatus;
    };

export interface PaletteStateValues {
  readonly state: State;
  readonly selectionState: State;

  /**
   * Mathematical state preparation before composition.
   * Alpha is preserved.
   * Not described as a browser observation.
   */
  readonly background: SRGB;
  readonly backgroundSource: "js-state-preparation";

  readonly text: PaletteValueText;
}

export interface PaletteValuesRow {
  readonly colorId: string;

  /** Position in the complete applied palette, starting with 1. */
  readonly ordinal: number;

  readonly name: string;
  readonly role: "color" | "reference";

  readonly original: ColorInput;
  readonly naming: PaletteExportName;

  readonly states: Readonly<Record<State, PaletteStateValues>>;
}

export interface PaletteValues {
  readonly version: 1;
  readonly namingVersion: "path-v1";

  readonly source: PaletteColumnId;
  readonly includeReferences: boolean;

  readonly conditions: {
    readonly composition: "source-over-encoded-srgb";
    readonly backdrop: OpaqueSRGB;
    readonly textPolicy: TextPolicy;

    /**
     * Rules used to prepare hover/active backgrounds.
     * Explicit state colors retain their notation and alpha.
     */
    readonly stateBackgrounds: Scene["states"];

    /**
     * null means native contrast-color(), not missing data.
     * Weighted parameters and paints come from the applied result.
     */
    readonly variant:
      | EvaluatedPalette["snapshot"]["configuration"]["current"]
      | null;
  };

  readonly execution: {
    readonly runtime: EvaluatedPalette["runtime"];
    readonly runtimeVersion: EvaluatedPalette["runtimeVersion"];
    readonly userAgent: string;
  };

  readonly totalAppliedColors: number;
  readonly excludedReferences: number;

  readonly rows: readonly PaletteValuesRow[];

  readonly availability: {
    readonly completeRows: number;
    readonly incompleteRows: number;
    readonly unavailableStates: number;
  };
}

export type PaletteValuesPreparation =
  | {
      readonly status: "ready";
      readonly values: PaletteValues;
    }
  | {
      readonly status: "naming-error";
      readonly errors: readonly ExportNameDiagnostic[];
    };

export type PaletteValuesErrorCode =
  | "invalid-options"
  | "source-unavailable"
  | "invalid-columns"
  | "unknown-export-key"
  | "empty-export"
  | "missing-state"
  | "invalid-state-identity";

export class PaletteValuesError extends Error {
  constructor(public readonly code: PaletteValuesErrorCode) {
    super(code);
    this.name = "PaletteValuesError";
  }
}

function textValue(result: CSSStateResult): PaletteValueText {
  if (result.status !== "ok") {
    return {
      status: result.status,
    };
  }

  return {
    status: "ok",
    source: "css",

    color: requireOpaque(result.foreground),
    branch: result.branch,

    observedComposite: requireOpaque(result.background),
  };
}

function stateValues(
  state: State,
  background: SRGB,
  result: CSSStateResult | undefined,
  policy: TextPolicy,
): PaletteStateValues {
  if (!result) {
    throw new PaletteValuesError("missing-state");
  }

  const selectionState = foregroundState(state, policy);

  if (result.state !== state || result.selectionState !== selectionState) {
    throw new PaletteValuesError("invalid-state-identity");
  }

  return {
    state,
    selectionState,

    background: copyColor(background),
    backgroundSource: "js-state-preparation",

    text: textValue(result),
  };
}

/**
 * Prepare complete applied palette values for serializers.
 *
 * Internal typed boundary, not a parser for arbitrary JSON.
 *
 * Does not:
 * - evaluate CSS again;
 * - choose text through JS;
 * - read filtered or displayed DOM rows;
 * - export sample text, geometry or font resources;
 * - replace source alpha with the observed opaque composite.
 *
 * Input data needed after hashing is copied before the first await.
 */
export async function preparePaletteValues(
  evaluation: EvaluatedPalette,
  options: PaletteValuesOptions,
  namingDependencies?: ExportNameDependencies,
): Promise<PaletteValuesPreparation> {
  if (
    (options.source !== "native" &&
      options.source !== "current" &&
      options.source !== "pinned") ||
    typeof options.includeReferences !== "boolean"
  ) {
    throw new PaletteValuesError("invalid-options");
  }

  const source = options.source;
  const includeReferences = options.includeReferences;

  const columnIds = evaluation.columns.map((column) => column.id);

  if (
    new Set(columnIds).size !== columnIds.length ||
    columnIds.some(
      (id) => id !== "native" && id !== "current" && id !== "pinned",
    )
  ) {
    throw new PaletteValuesError("invalid-columns");
  }

  if (!columnIds.includes(source)) {
    throw new PaletteValuesError("source-unavailable");
  }

  const snapshot = createPaletteSnapshot(
    evaluation.snapshot.configuration,
    evaluation.snapshot.colors,
  );

  const configuration = snapshot.configuration;

  if (source === "pinned" && configuration.pinned === null) {
    throw new PaletteValuesError("source-unavailable");
  }

  /*
   * Join the original complete result by identity.
   * Do not silently drop missing or duplicate result rows.
   */
  const joined = paletteAnalysisRows({
    ...evaluation,
    snapshot,
  });

  const exportKeys = new Map(options.exportKeys ?? []);

  const knownIds = new Set(snapshot.colors.map((color) => color.id));

  for (const colorId of exportKeys.keys()) {
    if (!knownIds.has(colorId)) {
      throw new PaletteValuesError("unknown-export-key");
    }
  }

  const selected = joined
    .map((row, index) => ({
      row,
      ordinal: index + 1,
    }))
    .filter(({ row }) => includeReferences || row.color.role !== "reference");

  if (selected.length === 0) {
    throw new PaletteValuesError("empty-export");
  }

  const nameInputs: ExportNameInput[] = [];

  /*
   * Capture numerical values and statuses synchronously.
   * No references to mutable evaluation results cross the await.
   */
  const capturedRows = selected.map(({ row, ordinal }) => {
    const color = row.color;

    const scene = sceneForPaletteColor(snapshot, color.id);
    const resolved = resolveScene(scene);

    const results = row.result.columns[source];

    if (!results) {
      throw new PaletteValuesError("missing-state");
    }

    const path = color.path === undefined ? undefined : [...color.path];

    const exportKey = exportKeys.get(color.id);

    nameInputs.push({
      colorId: color.id,
      ordinal,

      ...(path === undefined ? {} : { path }),

      ...(exportKey === undefined ? {} : { exportKey }),
    });

    const states: Record<State, PaletteStateValues> = {
      default: stateValues(
        "default",
        resolved.states.default.background,
        results.default,
        configuration.textPolicy,
      ),

      hover: stateValues(
        "hover",
        resolved.states.hover.background,
        results.hover,
        configuration.textPolicy,
      ),

      active: stateValues(
        "active",
        resolved.states.active.background,
        results.active,
        configuration.textPolicy,
      ),
    };

    return {
      colorId: color.id,
      ordinal,
      name: color.name,
      role: color.role,

      original: {
        notation: color.input.notation,
        color: copyColor(color.input.color),
      },

      states,
    };
  });

  const conditions: PaletteValues["conditions"] = {
    composition: "source-over-encoded-srgb",
    backdrop: requireOpaque(configuration.scene.backdrop),
    textPolicy: configuration.textPolicy,

    stateBackgrounds: structuredClone(configuration.scene.states),

    variant:
      source === "native"
        ? null
        : structuredClone(
            source === "current"
              ? configuration.current
              : configuration.pinned!,
          ),
  };

  const execution: PaletteValues["execution"] = {
    runtime: evaluation.runtime,
    runtimeVersion: evaluation.runtimeVersion,
    userAgent: evaluation.environment.userAgent,
  };

  const totalAppliedColors = snapshot.colors.length;

  const excludedReferences = totalAppliedColors - selected.length;

  const naming = await createPaletteExportNames(nameInputs, namingDependencies);

  if (naming.status === "error") {
    return {
      status: "naming-error",
      errors: naming.errors,
    };
  }

  const namesById = new Map(naming.names.map((name) => [name.colorId, name]));

  const rows: PaletteValuesRow[] = capturedRows.map((row) => {
    const name = namesById.get(row.colorId);

    if (!name) {
      throw new Error("missing-prepared-export-name");
    }

    return {
      ...row,
      naming: name,
    };
  });

  let completeRows = 0;
  let unavailableStates = 0;

  for (const row of rows) {
    let complete = true;

    for (const state of STATES) {
      if (row.states[state].text.status !== "ok") {
        unavailableStates += 1;
        complete = false;
      }
    }

    if (complete) {
      completeRows += 1;
    }
  }

  return {
    status: "ready",

    values: {
      version: 1,
      namingVersion: "path-v1",

      source,
      includeReferences,

      conditions,
      execution,

      totalAppliedColors,
      excludedReferences,

      rows,

      availability: {
        completeRows,
        incompleteRows: rows.length - completeRows,
        unavailableStates,
      },
    },
  };
}
