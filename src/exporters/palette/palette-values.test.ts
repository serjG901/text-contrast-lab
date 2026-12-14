import { describe, expect, it } from "vitest";

import { opaque, parseHex } from "../../domain/colors/srgb";

import { createExperiment } from "../../domain/experiment/configuration";

import { evaluateWeightedReference } from "../../domain/experiment/evaluate";

import { createPalette } from "../../domain/palette/palette";

import {
  createPaletteSnapshot,
  sceneForPaletteColor,
} from "../../domain/palette/palette-snapshot";

import type { State } from "../../domain/scene/scene";

import type {
  CSSFailureStatus,
  CSSStateResult,
} from "../../browser/color-execution/scene-runtime";

import type {
  EvaluatedPalette,
  PaletteColumnId,
} from "../../browser/palette/evaluate-palette";

import { preparePaletteValues } from "./palette-values";

import type { PaletteValuesPreparation } from "./palette-values";

function ready(result: PaletteValuesPreparation) {
  if (result.status !== "ready") {
    throw new Error(
      `Expected prepared values: ${JSON.stringify(result.errors)}`,
    );
  }

  return result.values;
}

function evaluation(): EvaluatedPalette {
  const initial = createExperiment(
    {
      label: "Private label",
      text: "Private text",
    },
    opaque([1, 1, 1]),
  );

  const configuration = {
    ...initial,

    textPolicy: "preserve-default" as const,

    scene: {
      ...initial.scene,

      states: {
        hover: {
          kind: "shade" as const,
          amount: -0.25,
        },

        active: {
          kind: "color" as const,
          input: parseHex("#ff000040"),
        },
      },
    },

    pinned: {
      ...initial.current,

      paints: {
        light: opaque([0.8, 0.7, 0.6]),
        dark: opaque([0.1, 0.2, 0.3]),
      },
    },
  };

  const entries = createPalette({
    kind: "custom",

    colors: [
      {
        id: "first",
        name: "First",
        input: parseHex("#2080df80"),
      },
      {
        id: "service",
        name: "Service",
        input: parseHex("#808080"),
      },
      {
        id: "last",
        name: "Last",
        input: parseHex("#12345600"),
      },
    ],
  });

  const colors = entries.map((entry) =>
    entry.id === "service" ? { ...entry, role: "reference" as const } : entry,
  );

  const snapshot = createPaletteSnapshot(configuration, colors);

  const makeStates = (
    colorId: string,
    id: PaletteColumnId,
  ): Record<State, CSSStateResult> => {
    const variant =
      id === "pinned" ? configuration.pinned : configuration.current;

    const reference = evaluateWeightedReference({
      scene: sceneForPaletteColor(snapshot, colorId),
      textPolicy: configuration.textPolicy,
      model: variant.model,
      paints: variant.paints,
    });

    const make = (state: State): CSSStateResult => ({
      status: "ok",
      source: "css",

      state,
      selectionState: reference.states[state].selectionState,

      branch: reference.states[state].branch,
      background: reference.scene.states[state].composite,
      foreground: reference.states[state].foreground,

      serialized: "test-fixture",

      observed: {
        background: "test-fixture",
        branch: "test-fixture",
        foreground: "test-fixture",
      },

      metrics: reference.states[state].metrics,
    });

    return {
      default: make("default"),
      hover: make("hover"),
      active: make("active"),
    };
  };

  return {
    version: 1,
    runtime: "tcl-palette-css",
    runtimeVersion: 1,

    snapshot,

    columns: [{ id: "native" }, { id: "current" }, { id: "pinned" }],

    /*
     * Deliberately reverse result order.
     * Joining must use identities, not positions.
     */
    rows: [...colors].reverse().map((color) => ({
      colorId: color.id,

      columns: {
        native: makeStates(color.id, "native"),
        current: makeStates(color.id, "current"),
        pinned: makeStates(color.id, "pinned"),
      },
    })),

    environment: {
      userAgent: "palette-values-test-fixture",
    },
  };
}

function replaceState(
  input: EvaluatedPalette,
  colorId: string,
  column: PaletteColumnId,
  state: State,
  result: CSSStateResult,
): EvaluatedPalette {
  return {
    ...input,

    rows: input.rows.map((row) => {
      if (row.colorId !== colorId) return row;

      const previous = row.columns[column];

      if (!previous) {
        throw new Error("Missing fixture column");
      }

      return {
        ...row,

        columns: {
          ...row.columns,

          [column]: {
            ...previous,
            [state]: result,
          },
        },
      };
    }),
  };
}

describe("prepare palette values", () => {
  it("joins by identity and preserves full-palette ordinals", async () => {
    const values = ready(
      await preparePaletteValues(evaluation(), {
        source: "current",
        includeReferences: false,
      }),
    );

    expect(
      values.rows.map((row) => [row.colorId, row.ordinal, row.naming.base]),
    ).toEqual([
      ["first", 1, "tcl-n-0001"],
      ["last", 3, "tcl-n-0003"],
    ]);

    expect(values.totalAppliedColors).toBe(3);
    expect(values.excludedReferences).toBe(1);
  });

  it("includes reference rows only by explicit choice", async () => {
    const values = ready(
      await preparePaletteValues(evaluation(), {
        source: "current",
        includeReferences: true,
      }),
    );

    expect(values.rows).toHaveLength(3);
    expect(values.rows[1].role).toBe("reference");
    expect(values.excludedReferences).toBe(0);
  });

  it("preserves source alpha and independent state preparation", async () => {
    const values = ready(
      await preparePaletteValues(evaluation(), {
        source: "current",
        includeReferences: false,
      }),
    );

    const row = values.rows[0];
    const original = row.original.color;

    expect(row.states.default.background).toEqual(original);

    expect(row.states.hover.background.alpha).toBe(128 / 255);

    expect(row.states.hover.background.channels[2]).toBeCloseTo(
      original.channels[2] * 0.75,
      14,
    );

    expect(row.states.active.background).toEqual(parseHex("#ff000040").color);

    expect(row.states.default.backgroundSource).toBe("js-state-preparation");

    expect(values.rows[1].states.default.background.alpha).toBe(0);

    expect(values.rows[1].states.default.background.channels).toEqual(
      parseHex("#12345600").color.channels,
    );
  });

  it("takes text colors from CSS observations, not JS selection", async () => {
    const input = evaluation();

    const original = input.rows.find((row) => row.colorId === "first")!.columns
      .current!.default;

    if (original.status !== "ok") {
      throw new Error("Expected successful fixture");
    }

    const observedText = opaque([0.12, 0.34, 0.56]);

    const modified = replaceState(input, "first", "current", "default", {
      ...original,
      foreground: observedText,
    });

    const values = ready(
      await preparePaletteValues(modified, {
        source: "current",
        includeReferences: false,
      }),
    );

    const text = values.rows[0].states.default.text;

    expect(text.status).toBe("ok");

    if (text.status !== "ok") {
      throw new Error("Expected prepared text");
    }

    expect(text.color).toEqual(observedText);
    expect(text.color.channels).not.toBe(observedText.channels);
  });

  it.each<CSSFailureStatus>([
    "unsupported",
    "invalid-result",
    "unparsed",
    "outside-domain",
    "forced-colors",
  ])("preserves unavailable status %s", async (status) => {
    const input = replaceState(evaluation(), "first", "current", "hover", {
      status,
      state: "hover",
      selectionState: "default",
      serialized: ["untrusted diagnostic text"],
    });

    const values = ready(
      await preparePaletteValues(input, {
        source: "current",
        includeReferences: false,
      }),
    );

    expect(values.rows[0].states.hover.text).toEqual({
      status,
    });

    expect(values.rows[0].states.hover.background.alpha).toBe(128 / 255);

    expect(values.availability).toEqual({
      completeRows: 1,
      incompleteRows: 1,
      unavailableStates: 1,
    });
  });

  it("uses the selected applied variant", async () => {
    const input = evaluation();

    const pinned = ready(
      await preparePaletteValues(input, {
        source: "pinned",
        includeReferences: false,
      }),
    );

    expect(pinned.conditions.variant).toEqual(
      input.snapshot.configuration.pinned,
    );

    const native = ready(
      await preparePaletteValues(input, {
        source: "native",
        includeReferences: false,
      }),
    );

    expect(native.conditions.variant).toBeNull();
    expect(native.source).toBe("native");
  });

  it("rejects a source absent from the applied columns", async () => {
    const input = evaluation();

    await expect(
      preparePaletteValues(
        {
          ...input,
          columns: [{ id: "current" }],
        },
        {
          source: "pinned",
          includeReferences: false,
        },
      ),
    ).rejects.toThrow("source-unavailable");
  });

  it("rejects a pinned source without a pinned configuration", async () => {
    const input = evaluation();

    await expect(
      preparePaletteValues(
        {
          ...input,

          snapshot: {
            ...input.snapshot,

            configuration: {
              ...input.snapshot.configuration,
              pinned: null,
            },
          },
        },
        {
          source: "pinned",
          includeReferences: false,
        },
      ),
    ).rejects.toThrow("source-unavailable");
  });

  it("rejects duplicate declared columns", async () => {
    const input = evaluation();

    await expect(
      preparePaletteValues(
        {
          ...input,
          columns: [{ id: "current" }, { id: "current" }],
        },
        {
          source: "current",
          includeReferences: false,
        },
      ),
    ).rejects.toThrow("invalid-columns");
  });

  it("rejects missing result rows", async () => {
    const input = evaluation();

    await expect(
      preparePaletteValues(
        {
          ...input,
          rows: input.rows.slice(1),
        },
        {
          source: "current",
          includeReferences: false,
        },
      ),
    ).rejects.toThrow("palette-result-count-mismatch");
  });

  it("rejects a missing selected column instead of inventing unavailability", async () => {
    const input = evaluation();

    const modified: EvaluatedPalette = {
      ...input,

      rows: input.rows.map((row) =>
        row.colorId === "first"
          ? {
              ...row,
              columns: {
                native: row.columns.native,
              },
            }
          : row,
      ),
    };

    await expect(
      preparePaletteValues(modified, {
        source: "current",
        includeReferences: false,
      }),
    ).rejects.toThrow("missing-state");
  });

  it("rejects an inconsistent state or selection-state identity", async () => {
    for (const selectionState of ["default", "hover"] as const) {
      const input = replaceState(evaluation(), "first", "current", "hover", {
        status: "unsupported",

        state: selectionState === "default" ? "active" : "hover",

        selectionState,
        serialized: [],
      });

      await expect(
        preparePaletteValues(input, {
          source: "current",
          includeReferences: false,
        }),
      ).rejects.toThrow("invalid-state-identity");
    }
  });

  it("rejects export keys for unknown rows", async () => {
    await expect(
      preparePaletteValues(evaluation(), {
        source: "current",
        includeReferences: false,

        exportKeys: new Map([["missing", "project.accent"]]),
      }),
    ).rejects.toThrow("unknown-export-key");
  });

  it("does not validate naming overrides for excluded reference rows", async () => {
    const values = ready(
      await preparePaletteValues(evaluation(), {
        source: "current",
        includeReferences: false,

        exportKeys: new Map([["service", " invalid key"]]),
      }),
    );

    expect(values.rows.map((row) => row.colorId)).toEqual(["first", "last"]);
  });

  it("returns naming diagnostics without partial prepared values", async () => {
    const input = evaluation();

    const modified: EvaluatedPalette = {
      ...input,

      snapshot: {
        ...input.snapshot,

        colors: input.snapshot.colors.map((color) => ({
          ...color,
          path: ["same", "token"],
        })),
      },
    };

    const result = await preparePaletteValues(modified, {
      source: "current",
      includeReferences: false,
    });

    expect(result.status).toBe("naming-error");
    expect(result).not.toHaveProperty("values");

    if (result.status !== "naming-error") {
      throw new Error("Expected naming diagnostics");
    }

    expect(result.errors).toEqual([
      {
        code: "duplicate-path",
        colorIds: ["first", "last"],
      },
    ]);
  });

  it("rejects an empty selection after excluding references", async () => {
    const input = evaluation();

    const modified: EvaluatedPalette = {
      ...input,

      snapshot: {
        ...input.snapshot,

        colors: input.snapshot.colors.map((color) => ({
          ...color,
          role: "reference",
        })),
      },
    };

    await expect(
      preparePaletteValues(modified, {
        source: "current",
        includeReferences: false,
      }),
    ).rejects.toThrow("empty-export");
  });

  it("captures input before asynchronous naming", async () => {
    const original = evaluation();

    const mutableRows = [...original.rows];

    const input: EvaluatedPalette = {
      ...original,
      rows: mutableRows,
    };

    let release!: () => void;

    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const exportKeys = new Map([
      ["first", "project.first"],
      ["last", "project.last"],
    ]);

    const running = preparePaletteValues(
      input,
      {
        source: "current",
        includeReferences: false,
        exportKeys,
      },
      {
        sha256: async (bytes) => {
          await gate;

          /*
           * Test-only deterministic digest.
           * The two keys have different final bytes.
           * Real SHA-256 is tested by export-names.test.ts.
           */
          const digest = new Uint8Array(32);
          digest[0] = bytes[bytes.length - 3];

          return digest;
        },
      },
    );

    mutableRows.splice(0);

    exportKeys.set("first", "changed");

    release();

    const values = ready(await running);

    expect(values.rows).toHaveLength(2);

    expect(values.rows[0].naming.exportKey).toBe("project.first");

    expect(values.rows[1].naming.exportKey).toBe("project.last");
  });

  it("returns independent data without mutating evaluation", async () => {
    const input = evaluation();
    const before = structuredClone(input);

    const values = ready(
      await preparePaletteValues(input, {
        source: "current",
        includeReferences: false,
      }),
    );

    expect(input).toEqual(before);

    expect(values.conditions.backdrop).not.toBe(
      input.snapshot.configuration.scene.backdrop,
    );

    expect(values.conditions.stateBackgrounds).not.toBe(
      input.snapshot.configuration.scene.states,
    );

    expect(values.conditions.variant).not.toBe(
      input.snapshot.configuration.current,
    );

    expect(values.rows[0].original.color.channels).not.toBe(
      input.snapshot.colors[0].input.color.channels,
    );
  });
});
