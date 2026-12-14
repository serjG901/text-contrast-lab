import type { State } from "../../domain/scene/scene";

import { sceneForPaletteColor } from "../../domain/palette/palette-snapshot";

import type { PaletteColor } from "../../domain/palette/palette";

import { compileSceneCSS } from "../../exporters/css/scene-css";

import type { SceneCSS, SceneCSSMethod } from "../../exporters/css/scene-css";

import type { CSSStateResult } from "../color-execution/scene-runtime";

import type { EvaluatedPalette, PaletteColumnId } from "./evaluate-palette";

import type { PaletteAnalysisRow } from "./palette-analysis";

export interface PaletteSampleColumn {
  readonly id: PaletteColumnId;

  /**
   * Concrete CSS scenarios for visible execution.
   * Not JS-calculated foreground or composite colors.
   */
  readonly scenarios: Readonly<Record<State, SceneCSS>>;

  /**
   * Previously completed batch observations.
   * ExperimentSample compares visible execution with these results.
   */
  readonly results: Readonly<Record<State, CSSStateResult>>;
}

export interface PaletteRowPresentation {
  readonly color: PaletteColor;
  readonly columns: readonly PaletteSampleColumn[];
}

function columnMethod(
  evaluation: EvaluatedPalette,
  id: PaletteColumnId,
): SceneCSSMethod {
  const configuration = evaluation.snapshot.configuration;

  switch (id) {
    case "native":
      return { kind: "native" };

    case "current":
      return {
        kind: "weighted",
        model: configuration.current.model,
        paints: configuration.current.paints,
      };

    case "pinned": {
      const pinned = configuration.pinned;

      if (!pinned) {
        throw new Error("missing-palette-pinned-model");
      }

      return {
        kind: "weighted",
        model: pinned.model,
        paints: pinned.paints,
      };
    }
  }
}

/**
 * Prepare one already joined analysis row for ExperimentSample.
 *
 * No browser reads, evaluation, metrics or color selection happen here.
 * All color conditions come from the applied snapshot.
 *
 * Call only for displayed rows, after filtering and pagination.
 * The complete palette is not recompiled on every progress update.
 *
 * Returned results and color use the evaluation's readonly contract.
 * Consumers must not mutate them.
 */
export function createPaletteRowPresentation(
  evaluation: EvaluatedPalette,
  row: PaletteAnalysisRow,
): PaletteRowPresentation {
  if (row.color.id !== row.result.colorId) {
    throw new Error("palette-row-identity-mismatch");
  }

  const scene = sceneForPaletteColor(evaluation.snapshot, row.color.id);

  const policy = evaluation.snapshot.configuration.textPolicy;

  const columns = evaluation.columns.map(({ id }): PaletteSampleColumn => {
    const results = row.result.columns[id];

    /*
     * A declared column must have all state observations.
     * Unsupported execution is an explicit result, not absence.
     */
    if (!results || !results.default || !results.hover || !results.active) {
      throw new Error("missing-palette-column-states");
    }

    const method = columnMethod(evaluation, id);

    return {
      id,

      scenarios: {
        default: compileSceneCSS(scene, method, "default", policy),

        hover: compileSceneCSS(scene, method, "hover", policy),

        active: compileSceneCSS(scene, method, "active", policy),
      },

      results,
    };
  });

  return {
    color: row.color,
    columns,
  };
}
