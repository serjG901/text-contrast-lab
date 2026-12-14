import { describe, expect, it } from "vitest";

import { parseHex } from "../../domain/colors/srgb";

import {
  createExperiment,
  defaultBackdrop,
} from "../../domain/experiment/configuration";

import { createPalette } from "../../domain/palette/palette";

import {
  createPaletteSnapshot,
  sceneForPaletteColor,
} from "../../domain/palette/palette-snapshot";

import type { State } from "../../domain/scene/scene";

import { compileSceneCSS } from "../../exporters/css/scene-css";

import type { CSSStateResult } from "../color-execution/scene-runtime";

import type { EvaluatedPalette } from "./evaluate-palette";

import { paletteAnalysisRows } from "./palette-analysis";

import { createPaletteRowPresentation } from "./palette-row-presentation";

function unavailableStates(): Record<State, CSSStateResult> {
  const make = (state: State): CSSStateResult => ({
    status: "unsupported",
    state,
    selectionState: "default",
    serialized: [],
  });

  return {
    default: make("default"),
    hover: make("hover"),
    active: make("active"),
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
        id: "first",
        name: "First",
        input: parseHex("#2080df80"),
        path: ["brand", "first"],
      },
      {
        id: "second",
        name: "Second",
        input: parseHex("#df2080"),
      },
    ],
  });

  return {
    version: 1,
    runtime: "tcl-palette-css",
    runtimeVersion: 1,

    snapshot: createPaletteSnapshot(configuration, colors),

    columns: [{ id: "native" }, { id: "current" }],

    /*
     * Deliberately differs from source-color order.
     * Joining must use identities.
     */
    rows: [
      {
        colorId: "second",
        columns: {
          native: unavailableStates(),
          current: unavailableStates(),
        },
      },
      {
        colorId: "first",
        columns: {
          native: unavailableStates(),
          current: unavailableStates(),
        },
      },
    ],

    environment: {
      userAgent: "test",
    },
  };
}

describe("palette row presentation", () => {
  it("uses the joined row identity and preserves provenance", () => {
    const input = evaluation();
    const row = paletteAnalysisRows(input)[0];

    const presentation = createPaletteRowPresentation(input, row);

    expect(presentation.color.id).toBe("first");
    expect(presentation.color.path).toEqual(["brand", "first"]);

    expect(presentation.columns.map((column) => column.id)).toEqual([
      "native",
      "current",
    ]);

    expect(presentation.columns[0].results).toBe(row.result.columns.native);
  });

  it("compiles all native states from the applied row scene", () => {
    const input = evaluation();
    const row = paletteAnalysisRows(input)[0];

    const presentation = createPaletteRowPresentation(input, row);
    const column = presentation.columns[0];

    const scene = sceneForPaletteColor(input.snapshot, "first");

    for (const state of ["default", "hover", "active"] as const) {
      expect(column.scenarios[state]).toEqual(
        compileSceneCSS(
          scene,
          { kind: "native" },
          state,
          input.snapshot.configuration.textPolicy,
        ),
      );
    }
  });

  it("uses the applied current model and paints", () => {
    const input = evaluation();
    const row = paletteAnalysisRows(input)[0];

    const presentation = createPaletteRowPresentation(input, row);
    const column = presentation.columns[1];

    const configuration = input.snapshot.configuration;
    const scene = sceneForPaletteColor(input.snapshot, "first");

    expect(column.scenarios.default).toEqual(
      compileSceneCSS(
        scene,
        {
          kind: "weighted",
          model: configuration.current.model,
          paints: configuration.current.paints,
        },
        "default",
        configuration.textPolicy,
      ),
    );
  });

  it("preserves unavailable observations instead of inventing results", () => {
    const input = evaluation();
    const row = paletteAnalysisRows(input)[0];

    const presentation = createPaletteRowPresentation(input, row);

    for (const column of presentation.columns) {
      for (const state of ["default", "hover", "active"] as const) {
        expect(column.results[state].status).toBe("unsupported");
      }
    }
  });

  it("rejects mismatched row identities", () => {
    const input = evaluation();
    const rows = paletteAnalysisRows(input);

    expect(() =>
      createPaletteRowPresentation(input, {
        color: rows[0].color,
        result: rows[1].result,
      }),
    ).toThrow("palette-row-identity-mismatch");
  });

  it("rejects an absent result for a declared column", () => {
    const input = evaluation();
    const row = paletteAnalysisRows(input)[0];

    expect(() =>
      createPaletteRowPresentation(input, {
        color: row.color,

        result: {
          colorId: row.color.id,
          columns: {
            native: row.result.columns.native,
          },
        },
      }),
    ).toThrow("missing-palette-column-states");
  });

  it("rejects a pinned column without an applied pinned model", () => {
    const input = evaluation();
    const row = paletteAnalysisRows(input)[0];

    const invalid: EvaluatedPalette = {
      ...input,
      columns: [{ id: "pinned" }],
    };

    expect(() =>
      createPaletteRowPresentation(invalid, {
        color: row.color,

        result: {
          colorId: row.color.id,
          columns: {
            pinned: unavailableStates(),
          },
        },
      }),
    ).toThrow("missing-palette-pinned-model");
  });

  it("does not mutate the applied evaluation", () => {
    const input = evaluation();
    const before = structuredClone(input);

    const rows = paletteAnalysisRows(input);

    for (const row of rows) {
      createPaletteRowPresentation(input, row);
    }

    expect(input).toEqual(before);
  });
});
