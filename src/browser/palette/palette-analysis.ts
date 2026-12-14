import type { State } from "../../domain/scene/scene";

import type { PaletteColor } from "../../domain/palette/palette";

import type { CSSStateResult } from "../color-execution/scene-runtime";

import type {
  EvaluatedPalette,
  PaletteColumnId,
  PaletteRowResult,
} from "./evaluate-palette";

export type PaletteDifferenceFilter =
  | "all"
  | "branch"
  | "foreground"
  | "unavailable";

export interface PaletteFilter {
  readonly query: string;
  readonly difference: PaletteDifferenceFilter;
}

export interface PaletteAnalysisRow {
  readonly color: PaletteColor;
  readonly result: PaletteRowResult;
}

export interface ColumnStatistics {
  readonly id: PaletteColumnId;

  readonly total: number;
  readonly available: number;
  readonly unavailable: number;

  /**
   * Fixed threshold for this summary.
   * Not a complete accessibility assessment.
   */
  readonly below45: number;
}

export interface PaletteStatistics {
  readonly state: State;

  readonly total: number;
  readonly references: number;

  readonly branchDifferences: number;
  readonly foregroundDifferences: number;
  readonly incompleteRows: number;

  readonly columns: readonly ColumnStatistics[];
}

export interface PalettePage<T> {
  readonly items: readonly T[];

  /** One-based page number. */
  readonly page: number;
  readonly pageCount: number;
  readonly pageSize: number;

  readonly total: number;

  /**
   * One-based visible range.
   * Both are zero for an empty result.
   */
  readonly from: number;
  readonly to: number;
}

export const PALETTE_PAGE_SIZES = [15, 30, 60] as const;

function successfulResults(
  row: PaletteRowResult,
  columnIds: readonly PaletteColumnId[],
  state: State,
): Array<Extract<CSSStateResult, { status: "ok" }>> {
  const results: Array<Extract<CSSStateResult, { status: "ok" }>> = [];

  for (const id of columnIds) {
    const result = row.columns[id]?.[state];

    if (result?.status === "ok") {
      results.push(result);
    }
  }

  return results;
}

function foregroundKey(
  result: Extract<CSSStateResult, { status: "ok" }>,
): string {
  /*
   * Compare observed coordinates, not formatting differences
   * between equivalent serialized strings.
   *
   * No hidden epsilon or conversion to 8-bit HEX.
   */
  return JSON.stringify([
    ...result.foreground.channels,
    result.foreground.alpha,
  ]);
}

export function rowDifferences(
  row: PaletteRowResult,
  columnIds: readonly PaletteColumnId[],
  state: State,
): {
  readonly branch: boolean;
  readonly foreground: boolean;
  readonly incomplete: boolean;
} {
  const available = successfulResults(row, columnIds, state);

  return {
    branch: new Set(available.map((result) => result.branch)).size > 1,

    foreground: new Set(available.map(foregroundKey)).size > 1,

    incomplete: available.length !== columnIds.length,
  };
}

/**
 * Join by identity, not by array position.
 *
 * A missing or duplicate result is an internal consistency error,
 * not an empty row that should silently disappear.
 */
export function paletteAnalysisRows(
  evaluation: EvaluatedPalette,
): PaletteAnalysisRow[] {
  const results = new Map<string, PaletteRowResult>();

  for (const row of evaluation.rows) {
    if (results.has(row.colorId)) {
      throw new Error("duplicate-palette-result");
    }

    results.set(row.colorId, row);
  }

  if (results.size !== evaluation.snapshot.colors.length) {
    throw new Error("palette-result-count-mismatch");
  }

  return evaluation.snapshot.colors.map((color) => {
    const result = results.get(color.id);

    if (!result) {
      throw new Error("missing-palette-result");
    }

    return { color, result };
  });
}

/**
 * Statistics always cover the complete applied palette.
 * Filtering and pagination are separate operations.
 */
export function summarizePalette(
  evaluation: EvaluatedPalette,
  state: State,
): PaletteStatistics {
  const rows = paletteAnalysisRows(evaluation);
  const ids = evaluation.columns.map((column) => column.id);

  const columns: ColumnStatistics[] = ids.map((id) => {
    let available = 0;
    let below45 = 0;

    for (const row of rows) {
      const result = row.result.columns[id]?.[state];

      if (result?.status !== "ok") continue;

      available++;

      if (result.metrics.wcag2.ratio < 4.5) {
        below45++;
      }
    }

    return {
      id,
      total: rows.length,
      available,
      unavailable: rows.length - available,
      below45,
    };
  });

  let branchDifferences = 0;
  let foregroundDifferences = 0;
  let incompleteRows = 0;

  for (const row of rows) {
    const difference = rowDifferences(row.result, ids, state);

    if (difference.branch) branchDifferences++;
    if (difference.foreground) foregroundDifferences++;
    if (difference.incomplete) incompleteRows++;
  }

  return {
    state,
    total: rows.length,

    references: rows.filter((row) => row.color.role === "reference").length,

    branchDifferences,
    foregroundDifferences,
    incompleteRows,

    columns,
  };
}

export function filterPaletteRows(
  rows: readonly PaletteAnalysisRow[],
  columnIds: readonly PaletteColumnId[],
  state: State,
  filter: PaletteFilter,
): PaletteAnalysisRow[] {
  const query = filter.query.trim().toLowerCase();

  return rows.filter((row) => {
    /*
     * Search stored identity, notation and source provenance.
     * Do not invent a quantized HEX representation.
     *
     * Dotted paths are convenient for token searches.
     * JSON notation preserves segment boundaries and empty names.
     * Neither representation replaces the stored path array.
     */
    const path = row.color.path;

    const searchable = [
      row.color.id,
      row.color.name,
      row.color.input.notation,

      ...(path === undefined
        ? []
        : [...path, path.join("."), JSON.stringify(path)]),
    ]
      .join(" ")
      .toLowerCase();

    if (query !== "" && !searchable.includes(query)) {
      return false;
    }

    if (filter.difference === "all") {
      return true;
    }

    const difference = rowDifferences(row.result, columnIds, state);

    switch (filter.difference) {
      case "branch":
        return difference.branch;

      case "foreground":
        return difference.foreground;

      case "unavailable":
        return difference.incomplete;

      default:
        throw new Error("invalid-palette-filter");
    }
  });
}

/**
 * Pure pagination. Does not change the underlying palette.
 */
export function paginatePalette<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize: number,
): PalettePage<T> {
  if (
    !Number.isSafeInteger(requestedPage) ||
    !PALETTE_PAGE_SIZES.some((size) => size === pageSize)
  ) {
    throw new Error("invalid-palette-pagination");
  }

  const total = items.length;

  if (total === 0) {
    return {
      items: [],
      page: 1,
      pageCount: 0,
      pageSize,
      total: 0,
      from: 0,
      to: 0,
    };
  }

  const pageCount = Math.ceil(total / pageSize);

  const page = Math.max(1, Math.min(requestedPage, pageCount));

  const start = (page - 1) * pageSize;
  const end = Math.min(start + pageSize, total);

  return {
    items: items.slice(start, end),
    page,
    pageCount,
    pageSize,
    total,
    from: start + 1,
    to: end,
  };
}
