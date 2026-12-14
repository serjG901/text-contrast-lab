import { toCSS } from "../../domain/colors/srgb";

import { STATES } from "../../domain/scene/scene";

import type { State } from "../../domain/scene/scene";

import type { PaletteValues, PaletteValuesRow } from "./palette-values";

import type { PaletteExportName } from "./export-names";

import type { PaletteValuesContent } from "./export-values-json";

export interface PaletteValuesCSSOptions {
  readonly content: PaletteValuesContent;

  /**
   * Explicit permission to omit complete rows whose text result
   * is unavailable in at least one state.
   *
   * The interface must obtain this permission from the user.
   */
  readonly allowPartial: boolean;
}

export interface PaletteCSSMappingEntry {
  readonly colorId: string;
  readonly ordinal: number;
  readonly name: string;

  readonly path?: readonly string[];
  readonly exportKey?: string;

  readonly base: string;

  readonly properties: {
    readonly text: string;
    readonly textHover: string;
    readonly textActive: string;

    readonly background?: string;
    readonly backgroundHover?: string;
    readonly backgroundActive?: string;
  };
}

export interface PaletteCSSExcludedEntry {
  readonly colorId: string;
  readonly ordinal: number;
  readonly name: string;

  readonly path?: readonly string[];
  readonly exportKey?: string;

  readonly reason: "unavailable-state";
  readonly unavailableStates: readonly State[];
}

export interface PaletteValuesCSSMapping {
  readonly format: "text-contrast-lab/palette-css-mapping";
  readonly version: 1;
  readonly namingVersion: "path-v1";

  readonly source: PaletteValues["source"];
  readonly content: PaletteValuesContent;
  readonly interpretation: "fixed-values";

  readonly conditions: PaletteValues["conditions"];
  readonly execution: PaletteValues["execution"];

  readonly selection: {
    readonly includeReferences: boolean;
    readonly totalAppliedColors: number;
    readonly excludedReferences: number;
    readonly candidateRows: number;
    readonly exportedRows: number;
    readonly omittedUnavailableRows: number;
    readonly partial: boolean;
  };

  readonly backdropProperty: "--tcl-palette-backdrop";

  readonly rows: readonly PaletteCSSMappingEntry[];
  readonly excluded: readonly PaletteCSSExcludedEntry[];
}

export interface PaletteValuesCSSArtifact {
  readonly format: "palette-values-css";
  readonly generatorVersion: 1;

  readonly css: string;

  /**
   * Separate example, not a second source of exported values.
   */
  readonly exampleCSS: string;

  readonly mapping: PaletteValuesCSSMapping;
  readonly mappingJSON: string;
}

export type PaletteValuesCSSExport =
  | {
      readonly status: "ready";
      readonly artifact: PaletteValuesCSSArtifact;
    }
  | {
      readonly status: "blocked";
      readonly reason: "partial-confirmation-required";
      readonly excluded: readonly PaletteCSSExcludedEntry[];
    }
  | {
      readonly status: "blocked";
      readonly reason: "no-complete-rows";
      readonly excluded: readonly PaletteCSSExcludedEntry[];
    };

const BACKDROP_PROPERTY = "--tcl-palette-backdrop" as const;

function unavailableStates(row: PaletteValuesRow): State[] {
  return STATES.filter((state) => row.states[state].text.status !== "ok");
}

function identity(row: PaletteValuesRow) {
  return {
    colorId: row.colorId,
    ordinal: row.ordinal,
    name: row.name,

    ...(row.naming.path === undefined ? {} : { path: [...row.naming.path] }),

    ...(row.naming.exportKey === undefined
      ? {}
      : { exportKey: row.naming.exportKey }),
  };
}

/**
 * Validate the naming output before inserting property names
 * into CSS syntax.
 *
 * This is a typed serializer boundary, not an arbitrary CSS parser.
 */
function assertNames(rows: readonly PaletteValuesRow[]): void {
  const seen = new Set<string>([BACKDROP_PROPERTY]);

  for (const row of rows) {
    const naming = row.naming;

    const validBase =
      /^tcl-(?:p|k)-[a-z0-9]+(?:-[a-z0-9]+)*-[a-f0-9]{12}$/.test(naming.base) ||
      /^tcl-n-[0-9]{4,}$/.test(naming.base);

    if (!validBase || naming.base.length > 80) {
      throw new Error("invalid-palette-css-name");
    }

    const expected: PaletteExportName["properties"] = {
      background: `--${naming.base}-background`,
      text: `--${naming.base}-text`,

      backgroundHover: `--${naming.base}-background-hover`,
      textHover: `--${naming.base}-text-hover`,

      backgroundActive: `--${naming.base}-background-active`,
      textActive: `--${naming.base}-text-active`,
    };

    for (const key of Object.keys(expected) as Array<keyof typeof expected>) {
      const property = naming.properties[key];

      if (property !== expected[key]) {
        throw new Error("invalid-palette-css-name");
      }

      if (seen.has(property)) {
        throw new Error("duplicate-palette-css-name");
      }

      seen.add(property);
    }
  }
}

function textProperty(naming: PaletteExportName, state: State): string {
  switch (state) {
    case "default":
      return naming.properties.text;

    case "hover":
      return naming.properties.textHover;

    case "active":
      return naming.properties.textActive;
  }
}

function backgroundProperty(naming: PaletteExportName, state: State): string {
  switch (state) {
    case "default":
      return naming.properties.background;

    case "hover":
      return naming.properties.backgroundHover;

    case "active":
      return naming.properties.backgroundActive;
  }
}

function example(row: PaletteValuesRow, includeBackground: boolean): string {
  const stateDeclarations = (state: State): string => {
    const declarations: string[] = [];

    if (includeBackground) {
      declarations.push(
        `  background-color: var(${backgroundProperty(row.naming, state)});`,
      );
    }

    declarations.push(`  color: var(${textProperty(row.naming, state)});`);

    return declarations.join("\n");
  };

  return `/*
 * Example for one exported row.
 * Geometry, typography and focus styles are not included.
 * Match the real opaque surface to the exported backdrop.
${
  includeBackground
    ? ""
    : " * Supply your existing matching background for each state.\n"
} */

.example-surface {
  background-color: var(${BACKDROP_PROPERTY});
}

.example-component {
${stateDeclarations("default")}
}

.example-component:hover {
${stateDeclarations("hover")}
}

.example-component:active {
${stateDeclarations("active")}
}
`;
}

/**
 * Serialize fixed CSS values from prepared applied-palette data.
 *
 * Does not:
 * - calculate text selection;
 * - evaluate CSS;
 * - include source labels in CSS comments;
 * - read filters, pagination or DOM;
 * - silently replace unavailable values.
 *
 * Returns no artifact when partial export is not authorized.
 */
export function exportPaletteValuesCSS(
  values: PaletteValues,
  options: PaletteValuesCSSOptions,
): PaletteValuesCSSExport {
  if (
    (options.content !== "text" && options.content !== "background-and-text") ||
    typeof options.allowPartial !== "boolean"
  ) {
    throw new Error("invalid-palette-css-options");
  }

  assertNames(values.rows);

  const complete: PaletteValuesRow[] = [];
  const excluded: PaletteCSSExcludedEntry[] = [];

  for (const row of values.rows) {
    const unavailable = unavailableStates(row);

    if (unavailable.length === 0) {
      complete.push(row);
    } else {
      excluded.push({
        ...identity(row),
        reason: "unavailable-state",
        unavailableStates: unavailable,
      });
    }
  }

  if (complete.length === 0) {
    return {
      status: "blocked",
      reason: "no-complete-rows",
      excluded,
    };
  }

  if (excluded.length > 0 && !options.allowPartial) {
    return {
      status: "blocked",
      reason: "partial-confirmation-required",
      excluded,
    };
  }

  const includeBackground = options.content === "background-and-text";

  const blocks = complete.map((row) => {
    const declarations: string[] = [];

    for (const state of STATES) {
      const value = row.states[state];

      if (value.text.status !== "ok") {
        throw new Error("inconsistent-palette-css-row");
      }

      if (includeBackground) {
        declarations.push(
          `  ${backgroundProperty(row.naming, state)}: ${toCSS(value.background)};`,
        );
      }

      declarations.push(
        `  ${textProperty(row.naming, state)}: ${toCSS(value.text.color)};`,
      );
    }

    return declarations.join("\n");
  });

  const css = `/*
 * Text Contrast Lab
 * Format: palette-values-css
 * Generator: 1
 * Naming: path-v1
 * Source: ${values.source}
 * Content: ${options.content}
 *
 * Fixed values, not a dynamic text-selection rule.
 * Text colors depend on the applied backdrop and state conditions.
 * Changing background values does not recalculate text colors.
 * Original background alpha is preserved when backgrounds are included.
 *
 * Exported rows: ${complete.length}
 * Omitted unavailable rows: ${excluded.length}
 *
 * See the companion JSON for source correspondence and conditions.
 * Geometry, typography and focus styles are not included.
 */

:root {
  ${BACKDROP_PROPERTY}: ${toCSS(values.conditions.backdrop)};

${blocks.join("\n\n")}
}
`;

  const rows: PaletteCSSMappingEntry[] = complete.map((row) => ({
    ...identity(row),

    base: row.naming.base,

    properties: {
      text: row.naming.properties.text,
      textHover: row.naming.properties.textHover,
      textActive: row.naming.properties.textActive,

      ...(includeBackground
        ? {
            background: row.naming.properties.background,
            backgroundHover: row.naming.properties.backgroundHover,
            backgroundActive: row.naming.properties.backgroundActive,
          }
        : {}),
    },
  }));

  const mapping: PaletteValuesCSSMapping = {
    format: "text-contrast-lab/palette-css-mapping",
    version: 1,
    namingVersion: values.namingVersion,

    source: values.source,
    content: options.content,
    interpretation: "fixed-values",

    conditions: structuredClone(values.conditions),
    execution: { ...values.execution },

    selection: {
      includeReferences: values.includeReferences,
      totalAppliedColors: values.totalAppliedColors,
      excludedReferences: values.excludedReferences,

      candidateRows: values.rows.length,
      exportedRows: complete.length,
      omittedUnavailableRows: excluded.length,
      partial: excluded.length > 0,
    },

    backdropProperty: BACKDROP_PROPERTY,

    rows,
    excluded,
  };

  return {
    status: "ready",

    artifact: {
      format: "palette-values-css",
      generatorVersion: 1,

      css,
      exampleCSS: example(complete[0], includeBackground),

      mapping,
      mappingJSON: `${JSON.stringify(mapping, null, 2)}\n`,
    },
  };
}
