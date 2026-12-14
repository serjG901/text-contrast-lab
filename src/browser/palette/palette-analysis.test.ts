import { describe, expect, it } from "vitest";

import { opaque } from "../../domain/colors/srgb";

import {
  createExperiment,
  defaultBackdrop,
} from "../../domain/experiment/configuration";

import { evaluateWCAG2 } from "../../domain/metrics/wcag2";

import { createPalette } from "../../domain/palette/palette";

import { createPaletteSnapshot } from "../../domain/palette/palette-snapshot";

import { parseHex } from "../../domain/colors/srgb";

import type { State } from "../../domain/scene/scene";

import type { TextBranch } from "../../domain/models/weighted-rgb";

import type { CSSStateResult } from "../color-execution/scene-runtime";

import type { EvaluatedPalette } from "./evaluate-palette";

import {
  filterPaletteRows,
  paginatePalette,
  paletteAnalysisRows,
  rowDifferences,
  summarizePalette,
} from "./palette-analysis";

function success(branch: TextBranch, channel: number): CSSStateResult {
  const background = opaque([0, 0, 0]);
  const foreground = opaque([channel, channel, channel]);

  return {
    status: "ok",
    source: "css",

    state: "default",
    selectionState: "default",

    branch,
    background,
    foreground,

    serialized: `color(srgb ${channel} ${channel} ${channel})`,

    observed: {
      background: "color(srgb 0 0 0)",
      branch: branch === "light" ? "color(srgb 1 1 1)" : "color(srgb 0 0 0)",
      foreground: `color(srgb ${channel} ${channel} ${channel})`,
    },

    metrics: {
      wcag2: evaluateWCAG2({ background, foreground }),
    },
  };
}

function unavailable(): CSSStateResult {
  return {
    status: "unsupported",
    state: "default",
    selectionState: "default",
    serialized: [],
  };
}

function states(
  result: CSSStateResult,
): Readonly<Record<State, CSSStateResult>> {
  return {
    default: result,
    hover: { ...result, state: "hover" },
    active: { ...result, state: "active" },
  };
}

function evaluation(): EvaluatedPalette {
  const configuration = createExperiment(
    {
      label: "Sample",
      text: "Sample text",
    },
    defaultBackdrop(false),
  );

  const colors = createPalette({
    kind: "custom",

    colors: [
      {
        id: "primary",
        name: "Primary",
        input: parseHex("#2080df"),
      },
      {
        id: "accent",
        name: "Accent",
        input: parseHex("#df2080"),
      },
      {
        id: "surface",
        name: "Surface",
        input: parseHex("#fff"),
      },
    ],
  });

  return {
    version: 1,
    runtime: "tcl-palette-css",
    runtimeVersion: 1,

    snapshot: createPaletteSnapshot(configuration, colors),

    columns: [{ id: "native" }, { id: "current" }],

    rows: [
      {
        colorId: "primary",

        columns: {
          native: states(success("dark", 0)),
          current: states(success("light", 1)),
        },
      },
      {
        colorId: "accent",

        columns: {
          native: states(success("light", 1)),
          current: states(success("light", 0.9)),
        },
      },
      {
        colorId: "surface",

        columns: {
          native: states(unavailable()),
          current: states(success("dark", 0)),
        },
      },
    ],

    environment: {
      userAgent: "test",
    },
  };
}

describe("palette differences", () => {
  it("distinguishes branch and actual foreground differences", () => {
    const input = evaluation();
    const ids = input.columns.map((column) => column.id);

    expect(rowDifferences(input.rows[0], ids, "default")).toEqual({
      branch: true,
      foreground: true,
      incomplete: false,
    });

    expect(rowDifferences(input.rows[1], ids, "default")).toEqual({
      branch: false,
      foreground: true,
      incomplete: false,
    });
  });

  it("does not treat an unavailable result as a color choice", () => {
    const input = evaluation();

    expect(
      rowDifferences(input.rows[2], ["native", "current"], "default"),
    ).toEqual({
      branch: false,
      foreground: false,
      incomplete: true,
    });
  });
});

describe("palette statistics and filters", () => {
  it("summarizes the complete applied palette", () => {
    const result = summarizePalette(evaluation(), "default");

    expect(result.total).toBe(3);
    expect(result.branchDifferences).toBe(1);
    expect(result.foregroundDifferences).toBe(2);
    expect(result.incompleteRows).toBe(1);

    expect(result.columns[0]).toMatchObject({
      id: "native",
      available: 2,
      unavailable: 1,
    });
  });

  it("filters branch differences separately", () => {
    const input = evaluation();
    const rows = paletteAnalysisRows(input);

    const result = filterPaletteRows(rows, ["native", "current"], "default", {
      query: "",
      difference: "branch",
    });

    expect(result.map((row) => row.color.id)).toEqual(["primary"]);
  });

  it("combines text search with a difference filter", () => {
    const input = evaluation();

    const result = filterPaletteRows(
      paletteAnalysisRows(input),
      ["native", "current"],
      "default",
      {
        query: "ACCENT",
        difference: "foreground",
      },
    );

    expect(result.map((row) => row.color.id)).toEqual(["accent"]);
  });

  it("searches original notation", () => {
    const input = evaluation();

    const result = filterPaletteRows(
      paletteAnalysisRows(input),
      ["native", "current"],
      "default",
      {
        query: "#2080df",
        difference: "all",
      },
    );

    expect(result).toHaveLength(1);
  });

  it("does not change the complete statistics when filtering", () => {
    const input = evaluation();
    const before = summarizePalette(input, "default");

    filterPaletteRows(
      paletteAnalysisRows(input),
      ["native", "current"],
      "default",
      {
        query: "",
        difference: "unavailable",
      },
    );

    expect(summarizePalette(input, "default")).toEqual(before);
  });

  it("detects inconsistent result identities", () => {
    const input = evaluation();

    expect(() =>
      paletteAnalysisRows({
        ...input,
        rows: input.rows.slice(1),
      }),
    ).toThrow("palette-result-count-mismatch");
  });
});

describe("palette pagination", () => {
  const items = Array.from({ length: 42 }, (_, index) => index);

  it("reports the exact range on a partial final page", () => {
    const page = paginatePalette(items, 2, 30);

    expect(page.page).toBe(2);
    expect(page.pageCount).toBe(2);

    expect(page.from).toBe(31);
    expect(page.to).toBe(42);
    expect(page.total).toBe(42);
    expect(page.items).toHaveLength(12);
  });

  it("clamps a page after the filtered result becomes smaller", () => {
    const page = paginatePalette(items.slice(0, 2), 5, 30);

    expect(page.page).toBe(1);
    expect(page.from).toBe(1);
    expect(page.to).toBe(2);
  });

  it("represents an empty result without a fictional page", () => {
    const page = paginatePalette([], 1, 30);

    expect(page.pageCount).toBe(0);
    expect(page.from).toBe(0);
    expect(page.to).toBe(0);
    expect(page.items).toEqual([]);
  });

  it("rejects unsupported page sizes", () => {
    expect(() => paginatePalette(items, 1, 1000)).toThrow(
      "invalid-palette-pagination",
    );
  });

  it("does not mutate the input array", () => {
    const before = [...items];

    paginatePalette(items, 1, 15);

    expect(items).toEqual(before);
  });
});

describe("palette provenance search", () => {
  function rowsWithPaths() {
    return paletteAnalysisRows(evaluation()).map((row, index) => ({
      ...row,

      color: {
        ...row.color,

        ...(index === 0
          ? {
              path: ["Brand", " semantic ", "цвет", "$root"],
            }
          : {}),
      },
    }));
  }

  it("searches a complete dotted token path without changing it", () => {
    const rows = rowsWithPaths();
    const before = structuredClone(rows);

    const found = filterPaletteRows(rows, ["native", "current"], "default", {
      query: "brand. semantic .цвет.$root",
      difference: "all",
    });

    expect(found.map((row) => row.color.id)).toEqual(["primary"]);

    expect(rows).toEqual(before);
  });

  it("searches individual source path segments", () => {
    const found = filterPaletteRows(
      rowsWithPaths(),
      ["native", "current"],
      "default",
      {
        query: "ЦВЕТ",
        difference: "all",
      },
    );

    expect(found.map((row) => row.color.id)).toEqual(["primary"]);
  });

  it("combines provenance search with a difference filter", () => {
    const found = filterPaletteRows(
      rowsWithPaths(),
      ["native", "current"],
      "default",
      {
        query: "brand",
        difference: "branch",
      },
    );

    expect(found.map((row) => row.color.id)).toEqual(["primary"]);
  });

  it("supports JSON path notation with empty segments", () => {
    const rows = paletteAnalysisRows(evaluation()).map((row, index) => ({
      ...row,

      color: {
        ...row.color,

        ...(index === 0 ? { path: ["brand", "", "accent"] } : {}),
      },
    }));

    const found = filterPaletteRows(rows, ["native", "current"], "default", {
      query: '["brand","","accent"]',
      difference: "all",
    });

    expect(found.map((row) => row.color.id)).toEqual(["primary"]);
  });
});
