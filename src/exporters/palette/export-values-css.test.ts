import { describe, expect, it } from "vitest";

import { opaque, srgb, toCSS } from "../../domain/colors/srgb";

import type { State } from "../../domain/scene/scene";

import type { PaletteExportName } from "./export-names";

import type {
  PaletteStateValues,
  PaletteValues,
  PaletteValuesRow,
} from "./palette-values";

import { exportPaletteValuesCSS } from "./export-values-css";

import type { PaletteValuesCSSExport } from "./export-values-css";

import { createExperiment } from "../../domain/experiment/configuration";

function naming(colorId: string, ordinal: number): PaletteExportName {
  const base = `tcl-n-${String(ordinal).padStart(4, "0")}`;

  return {
    colorId,
    ordinal,
    basis: "ordinal",
    base,

    properties: {
      background: `--${base}-background`,
      text: `--${base}-text`,

      backgroundHover: `--${base}-background-hover`,
      textHover: `--${base}-text-hover`,

      backgroundActive: `--${base}-background-active`,
      textActive: `--${base}-text-active`,
    },
  };
}

function row(colorId: string, ordinal: number): PaletteValuesRow {
  const background = srgb([0.123456789, 0.5, 1], 0.37);

  const state = (name: State): PaletteStateValues => ({
    state: name,
    selectionState: "default",

    background:
      name === "active"
        ? srgb([1, 0, 0], 0.25)
        : srgb(background.channels, background.alpha),

    backgroundSource: "js-state-preparation",

    text: {
      status: "ok",
      source: "css",

      color: opaque([0.9, 0.8, 0.7]),
      branch: "light",

      observedComposite: opaque([0.4, 0.5, 0.6]),
    },
  });

  return {
    colorId,
    ordinal,

    name: `Color ${ordinal}`,
    role: "color",

    original: {
      notation: toCSS(background),
      color: background,
    },

    naming: naming(colorId, ordinal),

    states: {
      default: state("default"),
      hover: state("hover"),
      active: state("active"),
    },
  };
}

function values(): PaletteValues {
  return {
    version: 1,
    namingVersion: "path-v1",

    source: "current",
    includeReferences: false,

    conditions: {
      composition: "source-over-encoded-srgb",
      backdrop: opaque([1, 1, 1]),
      textPolicy: "preserve-default",

      stateBackgrounds: {
        hover: { kind: "default" },

        active: {
          kind: "color",

          input: {
            notation: "fixture red",
            color: srgb([1, 0, 0], 0.25),
          },
        },
      },

      variant: createExperiment(
        {
          label: "Fixture",
          text: "Fixture",
        },
        opaque([1, 1, 1]),
      ).current,
    },

    execution: {
      runtime: "tcl-palette-css",
      runtimeVersion: 1,
      userAgent: "css-export-test-fixture",
    },

    totalAppliedColors: 3,
    excludedReferences: 1,

    rows: [row("first", 1), row("last", 3)],

    availability: {
      completeRows: 2,
      incompleteRows: 0,
      unavailableStates: 0,
    },
  };
}

function incompleteValues(): PaletteValues {
  const input = values();
  const first = input.rows[0];

  return {
    ...input,

    rows: [
      {
        ...first,

        states: {
          ...first.states,

          hover: {
            ...first.states.hover,

            text: {
              status: "unsupported",
            },
          },
        },
      },

      input.rows[1],
    ],

    availability: {
      completeRows: 1,
      incompleteRows: 1,
      unavailableStates: 1,
    },
  };
}

function ready(result: PaletteValuesCSSExport) {
  if (result.status !== "ready") {
    throw new Error(`Expected CSS artifact: ${result.reason}`);
  }

  return result.artifact;
}

describe("palette values CSS", () => {
  it("exports fixed values for every prepared row", () => {
    const artifact = ready(
      exportPaletteValuesCSS(values(), {
        content: "background-and-text",
        allowPartial: false,
      }),
    );

    expect(artifact.css).toContain(":root {");

    expect(artifact.css).toContain("--tcl-n-0001-background:");

    expect(artifact.css).toContain("--tcl-n-0003-background:");

    expect(artifact.css).not.toContain("--tcl-n-0002-");

    expect(artifact.mapping.rows).toHaveLength(2);

    expect(artifact.mapping.selection).toEqual({
      includeReferences: false,
      totalAppliedColors: 3,
      excludedReferences: 1,

      candidateRows: 2,
      exportedRows: 2,
      omittedUnavailableRows: 0,
      partial: false,
    });
  });

  it("exports the concrete backdrop separately", () => {
    const input = values();

    const artifact = ready(
      exportPaletteValuesCSS(input, {
        content: "background-and-text",
        allowPartial: false,
      }),
    );

    expect(artifact.css).toContain(
      `--tcl-palette-backdrop: ${toCSS(input.conditions.backdrop)};`,
    );

    expect(artifact.mapping.backdropProperty).toBe("--tcl-palette-backdrop");
  });

  it("preserves alpha and fractional coordinates", () => {
    const artifact = ready(
      exportPaletteValuesCSS(values(), {
        content: "background-and-text",
        allowPartial: false,
      }),
    );

    expect(artifact.css).toContain(
      "--tcl-n-0001-background: color(srgb 0.123456789 0.5 1 / 0.37);",
    );

    expect(artifact.css).toContain(
      "--tcl-n-0001-background-active: color(srgb 1 0 0 / 0.25);",
    );

    expect(artifact.css).not.toContain("color(srgb 0.4 0.5 0.6 / 1)");
  });

  it("exports prepared CSS text paints without recalculating them", () => {
    const artifact = ready(
      exportPaletteValuesCSS(values(), {
        content: "background-and-text",
        allowPartial: false,
      }),
    );

    for (const suffix of ["text", "text-hover", "text-active"]) {
      expect(artifact.css).toContain(
        `--tcl-n-0001-${suffix}: color(srgb 0.9 0.8 0.7 / 1);`,
      );
    }
  });

  it("omits row backgrounds in text-only mode", () => {
    const artifact = ready(
      exportPaletteValuesCSS(values(), {
        content: "text",
        allowPartial: false,
      }),
    );

    expect(artifact.css).toContain("--tcl-n-0001-text:");

    expect(artifact.css).not.toContain("--tcl-n-0001-background:");

    expect(artifact.mapping.rows[0].properties).toEqual({
      text: "--tcl-n-0001-text",
      textHover: "--tcl-n-0001-text-hover",
      textActive: "--tcl-n-0001-text-active",
    });

    expect(artifact.exampleCSS).not.toContain("var(--tcl-n-0001-background");

    expect(artifact.exampleCSS).toContain(
      "Supply your existing matching background",
    );

    expect(artifact.mapping.conditions).toEqual(values().conditions);
  });

  it("requires explicit permission for a partial CSS export", () => {
    const result = exportPaletteValuesCSS(incompleteValues(), {
      content: "background-and-text",
      allowPartial: false,
    });

    expect(result.status).toBe("blocked");

    if (result.status !== "blocked") {
      throw new Error("Expected blocked export");
    }

    expect(result.reason).toBe("partial-confirmation-required");

    expect(result.excluded).toEqual([
      {
        colorId: "first",
        ordinal: 1,
        name: "Color 1",

        reason: "unavailable-state",
        unavailableStates: ["hover"],
      },
    ]);

    expect(result).not.toHaveProperty("artifact");
  });

  it("omits a whole incomplete row after explicit permission", () => {
    const artifact = ready(
      exportPaletteValuesCSS(incompleteValues(), {
        content: "background-and-text",
        allowPartial: true,
      }),
    );

    expect(artifact.css).not.toContain("--tcl-n-0001-");

    expect(artifact.css).toContain("--tcl-n-0003-background:");

    expect(artifact.mapping.rows.map((entry) => entry.colorId)).toEqual([
      "last",
    ]);

    expect(artifact.mapping.selection.partial).toBe(true);

    expect(artifact.mapping.selection.omittedUnavailableRows).toBe(1);

    expect(artifact.exampleCSS).toContain("var(--tcl-n-0003-text)");

    expect(artifact.exampleCSS).not.toContain("--tcl-n-0001-");
  });

  it("blocks export when there are no complete rows", () => {
    const input = incompleteValues();

    const withoutCompleteRows: PaletteValues = {
      ...input,
      rows: [input.rows[0]],
    };

    for (const allowPartial of [false, true]) {
      const result = exportPaletteValuesCSS(withoutCompleteRows, {
        content: "text",
        allowPartial,
      });

      expect(result.status).toBe("blocked");

      if (result.status !== "blocked") {
        throw new Error("Expected blocked export");
      }

      expect(result.reason).toBe("no-complete-rows");
      expect(result).not.toHaveProperty("artifact");
    }
  });

  it("derives completeness from states, not cached availability counts", () => {
    const input = incompleteValues();

    const result = exportPaletteValuesCSS(
      {
        ...input,

        availability: {
          completeRows: 2,
          incompleteRows: 0,
          unavailableStates: 0,
        },
      },
      {
        content: "text",
        allowPartial: false,
      },
    );

    expect(result.status).toBe("blocked");

    if (result.status !== "blocked") {
      throw new Error("Expected blocked export");
    }

    expect(result.reason).toBe("partial-confirmation-required");
  });

  it("keeps user labels and paths out of CSS syntax and comments", () => {
    const input = values();
    const first = input.rows[0];

    const hostileName = "*/ body { color: red; } /*";
    const hostilePath = ["</style>", "/* private token */"];

    const modified: PaletteValues = {
      ...input,

      rows: [
        {
          ...first,
          name: hostileName,

          naming: {
            ...first.naming,
            path: hostilePath,
          },
        },

        input.rows[1],
      ],
    };

    const artifact = ready(
      exportPaletteValuesCSS(modified, {
        content: "background-and-text",
        allowPartial: false,
      }),
    );

    expect(artifact.css).not.toContain(hostileName);
    expect(artifact.css).not.toContain(hostilePath[0]);
    expect(artifact.exampleCSS).not.toContain(hostileName);

    expect(artifact.mapping.rows[0].name).toBe(hostileName);

    expect(artifact.mapping.rows[0].path).toEqual(hostilePath);

    expect(JSON.parse(artifact.mappingJSON)).toEqual(artifact.mapping);
  });

  it("rejects a malformed CSS base", () => {
    const input = values();
    const first = input.rows[0];

    expect(() =>
      exportPaletteValuesCSS(
        {
          ...input,

          rows: [
            {
              ...first,

              naming: {
                ...first.naming,
                base: "bad; color: red",
              },
            },
          ],
        },
        {
          content: "text",
          allowPartial: false,
        },
      ),
    ).toThrow("invalid-palette-css-name");
  });

  it("rejects a property that does not match its generated base", () => {
    const input = values();
    const first = input.rows[0];

    expect(() =>
      exportPaletteValuesCSS(
        {
          ...input,

          rows: [
            {
              ...first,

              naming: {
                ...first.naming,

                properties: {
                  ...first.naming.properties,
                  text: "--unrelated-property",
                },
              },
            },
          ],
        },
        {
          content: "text",
          allowPartial: false,
        },
      ),
    ).toThrow("invalid-palette-css-name");
  });

  it("rejects duplicate final property names", () => {
    const input = values();

    expect(() =>
      exportPaletteValuesCSS(
        {
          ...input,

          rows: [
            input.rows[0],

            {
              ...input.rows[1],
              naming: input.rows[0].naming,
            },
          ],
        },
        {
          content: "text",
          allowPartial: false,
        },
      ),
    ).toThrow("duplicate-palette-css-name");
  });

  it("returns independent correspondence data", () => {
    const input = values();
    const before = structuredClone(input);

    const artifact = ready(
      exportPaletteValuesCSS(input, {
        content: "background-and-text",
        allowPartial: false,
      }),
    );

    expect(input).toEqual(before);

    expect(artifact.mapping.conditions).not.toBe(input.conditions);

    expect(artifact.mapping.conditions.backdrop.channels).not.toBe(
      input.conditions.backdrop.channels,
    );

    expect(artifact.mapping.execution).not.toBe(input.execution);

    expect(artifact.mapping.rows[0].properties).not.toBe(
      input.rows[0].naming.properties,
    );
  });

  it("produces reproducible output", () => {
    const input = values();

    expect(
      exportPaletteValuesCSS(input, {
        content: "background-and-text",
        allowPartial: false,
      }),
    ).toEqual(
      exportPaletteValuesCSS(structuredClone(input), {
        content: "background-and-text",
        allowPartial: false,
      }),
    );
  });

  it("rejects an invalid content mode at runtime", () => {
    expect(() =>
      exportPaletteValuesCSS(values(), {
        content: "invalid" as "text",
        allowPartial: false,
      }),
    ).toThrow("invalid-palette-css-options");
  });

  it("rejects a non-boolean partial permission at runtime", () => {
    expect(() =>
      exportPaletteValuesCSS(values(), {
        content: "text",
        allowPartial: "yes" as unknown as boolean,
      }),
    ).toThrow("invalid-palette-css-options");
  });
});
