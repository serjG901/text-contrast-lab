import { copyConfiguration } from "../../domain/experiment/configuration";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import { requireOpaque } from "../../domain/colors/srgb";

import type { OpaqueSRGB } from "../../domain/colors/srgb";

import { sceneForPaletteColor } from "../../domain/palette/palette-snapshot";

import type {
  EvaluatedPalette,
  PaletteColumnId,
} from "../../browser/palette/evaluate-palette";

import { exportColorClass } from "../css/export-color-class";

import type { ColorClassExport } from "../css/export-color-class";

import { exportColorFunctions } from "../css/export-color-functions";

import type { ColorFunctionsExport } from "../css/export-color-functions";

export type PaletteDynamicFormat = "css-color-class" | "css-color-functions";

export type PaletteDynamicOptions =
  | {
      readonly source: PaletteColumnId;
      readonly colorId: string;
      readonly format: "css-color-class";

      /**
       * Explicit fallback, not a contrast guarantee.
       */
      readonly fallback: OpaqueSRGB;
    }
  | {
      readonly source: PaletteColumnId;
      readonly colorId: string;
      readonly format: "css-color-functions";
    };

export interface PaletteDynamicContext {
  /**
   * Independent configuration for the selected applied row.
   *
   * Also supplied to verifyExport(), so verification uses
   * the same row and conditions as artifact preparation.
   */
  readonly configuration: ExperimentConfiguration;

  readonly row: {
    readonly colorId: string;

    /** Position in the complete applied palette, starting with 1. */
    readonly ordinal: number;

    readonly name: string;
    readonly path?: readonly string[];
  };
}

export type PaletteDynamicExport =
  | (PaletteDynamicContext & {
      readonly format: "css-color-class";
      readonly artifact: ColorClassExport;
    })
  | (PaletteDynamicContext & {
      readonly format: "css-color-functions";
      readonly artifact: ColorFunctionsExport;
    });

export type PaletteDynamicErrorCode =
  | "invalid-options"
  | "source-unavailable"
  | "invalid-columns"
  | "unknown-color";

export class PaletteDynamicError extends Error {
  constructor(public readonly code: PaletteDynamicErrorCode) {
    super(code);
    this.name = "PaletteDynamicError";
  }
}

function assertSource(
  evaluation: EvaluatedPalette,
  source: PaletteColumnId,
): void {
  if (source !== "native" && source !== "current" && source !== "pinned") {
    throw new PaletteDynamicError("invalid-options");
  }

  const ids = evaluation.columns.map((column) => column.id);

  if (
    new Set(ids).size !== ids.length ||
    ids.some((id) => id !== "native" && id !== "current" && id !== "pinned")
  ) {
    throw new PaletteDynamicError("invalid-columns");
  }

  if (!ids.includes(source)) {
    throw new PaletteDynamicError("source-unavailable");
  }

  if (
    source === "pinned" &&
    evaluation.snapshot.configuration.pinned === null
  ) {
    throw new PaletteDynamicError("source-unavailable");
  }
}

/**
 * Capture the conditions of one applied palette row.
 *
 * Does not:
 * - use current R1 settings;
 * - use a filtered or paginated row position;
 * - calculate CSS or JS text selection;
 * - require a successful batch result for that row;
 * - mutate the applied palette.
 *
 * Batch availability and dynamic artifact verification are separate.
 */
export function paletteDynamicContext(
  evaluation: EvaluatedPalette,
  source: PaletteColumnId,
  colorId: string,
): PaletteDynamicContext {
  assertSource(evaluation, source);

  if (typeof colorId !== "string") {
    throw new PaletteDynamicError("invalid-options");
  }

  const index = evaluation.snapshot.colors.findIndex(
    (color) => color.id === colorId,
  );

  if (index < 0) {
    throw new PaletteDynamicError("unknown-color");
  }

  const color = evaluation.snapshot.colors[index];

  const configuration = copyConfiguration(evaluation.snapshot.configuration);

  /*
   * The row provides the default background.
   * Backdrop and state rules come from the applied snapshot.
   *
   * Do not use the separate manual-sample background stored
   * inside snapshot.configuration.scene.background.
   */
  const scene = sceneForPaletteColor(evaluation.snapshot, colorId);

  return {
    configuration: {
      ...configuration,
      scene,
    },

    row: {
      colorId: color.id,
      ordinal: index + 1,
      name: color.name,

      ...(color.path === undefined ? {} : { path: [...color.path] }),
    },
  };
}

/**
 * Export a dynamic rule from applied palette conditions.
 *
 * Reuses the existing class/function exporters.
 * No parallel model, composition or state implementation exists here.
 *
 * A generated artifact is not automatically a verified artifact.
 * Pass artifact and configuration together to verifyExport().
 */
export function exportPaletteDynamicRule(
  evaluation: EvaluatedPalette,
  options: PaletteDynamicOptions,
): PaletteDynamicExport {
  if (
    options.format !== "css-color-class" &&
    options.format !== "css-color-functions"
  ) {
    throw new PaletteDynamicError("invalid-options");
  }

  const context = paletteDynamicContext(
    evaluation,
    options.source,
    options.colorId,
  );

  if (options.format === "css-color-class") {
    const fallback = requireOpaque(options.fallback);

    return {
      ...context,

      format: "css-color-class",

      artifact: exportColorClass(context.configuration, {
        source: options.source,
        fallback,
      }),
    };
  }

  return {
    ...context,

    format: "css-color-functions",

    artifact: exportColorFunctions(context.configuration, options.source),
  };
}
