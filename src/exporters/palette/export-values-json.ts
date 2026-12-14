import { copyColor, requireOpaque } from "../../domain/colors/srgb";

import type { State } from "../../domain/scene/scene";

import type {
  PaletteStateValues,
  PaletteValues,
  PaletteValuesRow,
} from "./palette-values";

export type PaletteValuesContent = "text" | "background-and-text";

export interface PaletteValuesJSONDocument {
  readonly format: "text-contrast-lab/palette-values";
  readonly version: 1;

  readonly namingVersion: "path-v1";
  readonly content: PaletteValuesContent;

  readonly source: PaletteValues["source"];

  readonly interpretation: "fixed-values";

  readonly conditions: PaletteValues["conditions"];
  readonly execution: PaletteValues["execution"];

  readonly selection: {
    readonly includeReferences: boolean;
    readonly totalAppliedColors: number;
    readonly exportedRows: number;
    readonly excludedReferences: number;
  };

  readonly availability: PaletteValues["availability"];

  readonly rows: readonly PaletteValuesJSONRow[];
}

export interface PaletteValuesJSONRow {
  readonly colorId: string;
  readonly ordinal: number;

  readonly name: string;
  readonly role: PaletteValuesRow["role"];

  readonly path?: readonly string[];
  readonly exportKey?: string;

  readonly naming: {
    readonly basis: PaletteValuesRow["naming"]["basis"];
    readonly base: string;

    readonly properties: {
      readonly text: string;
      readonly textHover: string;
      readonly textActive: string;

      readonly background?: string;
      readonly backgroundHover?: string;
      readonly backgroundActive?: string;
    };
  };

  readonly original?: PaletteValuesRow["original"];

  readonly states: Readonly<Record<State, PaletteValuesJSONState>>;
}

export interface PaletteValuesJSONState {
  readonly state: State;
  readonly selectionState: State;

  readonly background?: PaletteStateValues["background"];
  readonly backgroundSource?: "js-state-preparation";

  readonly text:
    | {
        readonly status: "ok";
        readonly source: "css";

        readonly color: Extract<
          PaletteStateValues["text"],
          { status: "ok" }
        >["color"];

        readonly branch: Extract<
          PaletteStateValues["text"],
          { status: "ok" }
        >["branch"];
      }
    | {
        readonly status: Exclude<PaletteStateValues["text"]["status"], "ok">;
      };
}

export interface PaletteValuesJSONExport {
  readonly format: "palette-values-json";

  readonly document: PaletteValuesJSONDocument;
  readonly json: string;
}

function exportState(
  value: PaletteStateValues,
  includeBackground: boolean,
): PaletteValuesJSONState {
  const text: PaletteValuesJSONState["text"] =
    value.text.status === "ok"
      ? {
          status: "ok",
          source: "css",
          color: requireOpaque(value.text.color),
          branch: value.text.branch,
        }
      : {
          status: value.text.status,
        };

  return {
    state: value.state,
    selectionState: value.selectionState,

    ...(includeBackground
      ? {
          background: copyColor(value.background),
          backgroundSource: value.backgroundSource,
        }
      : {}),

    text,
  };
}

/**
 * Serialize prepared fixed values.
 *
 * No evaluation, filtering, hashing or DOM reads happen here.
 * Preparation must finish successfully before this function is called.
 *
 * The returned document is independent of the prepared input.
 */
export function exportPaletteValuesJSON(
  values: PaletteValues,
  content: PaletteValuesContent,
): PaletteValuesJSONExport {
  if (content !== "text" && content !== "background-and-text") {
    throw new Error("invalid-palette-export-content");
  }

  const includeBackground = content === "background-and-text";

  const rows: PaletteValuesJSONRow[] = values.rows.map((row) => {
    const properties = row.naming.properties;

    return {
      colorId: row.colorId,
      ordinal: row.ordinal,

      name: row.name,
      role: row.role,

      ...(row.naming.path === undefined ? {} : { path: [...row.naming.path] }),

      ...(row.naming.exportKey === undefined
        ? {}
        : { exportKey: row.naming.exportKey }),

      naming: {
        basis: row.naming.basis,
        base: row.naming.base,

        properties: {
          text: properties.text,
          textHover: properties.textHover,
          textActive: properties.textActive,

          ...(includeBackground
            ? {
                background: properties.background,

                backgroundHover: properties.backgroundHover,

                backgroundActive: properties.backgroundActive,
              }
            : {}),
        },
      },

      ...(includeBackground
        ? {
            original: {
              notation: row.original.notation,
              color: copyColor(row.original.color),
            },
          }
        : {}),

      states: {
        default: exportState(row.states.default, includeBackground),

        hover: exportState(row.states.hover, includeBackground),

        active: exportState(row.states.active, includeBackground),
      },
    };
  });

  const document: PaletteValuesJSONDocument = {
    format: "text-contrast-lab/palette-values",
    version: 1,

    namingVersion: values.namingVersion,
    content,

    source: values.source,
    interpretation: "fixed-values",

    conditions: structuredClone(values.conditions),
    execution: { ...values.execution },

    selection: {
      includeReferences: values.includeReferences,
      totalAppliedColors: values.totalAppliedColors,
      exportedRows: rows.length,
      excludedReferences: values.excludedReferences,
    },

    availability: { ...values.availability },

    rows,
  };

  return {
    format: "palette-values-json",
    document,
    json: `${JSON.stringify(document, null, 2)}\n`,
  };
}
