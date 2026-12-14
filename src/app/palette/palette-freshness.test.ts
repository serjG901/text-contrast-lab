import { describe, expect, it } from "vitest";

import { opaque, parseHex } from "../../domain/colors/srgb";

import {
  createExperiment,
  defaultBackdrop,
} from "../../domain/experiment/configuration";

import { createPalette } from "../../domain/palette/palette";

import { createPaletteSnapshot } from "../../domain/palette/palette-snapshot";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import {
  comparePaletteFreshness,
  palettePresentationKey,
} from "./palette-freshness";

function fixture() {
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
        id: "accent",
        name: "Accent",
        input: parseHex("#2080df80"),
        path: ["brand", "accent"],
      },
    ],
  });

  return {
    configuration,
    snapshot: createPaletteSnapshot(configuration, colors),
  };
}

function compare(configuration: ExperimentConfiguration) {
  const source = fixture();

  return comparePaletteFreshness({
    snapshot: source.snapshot,
    configuration,

    appliedSourceKey: "source-a",
    currentSourceKey: "source-a",

    experimentDraftsValid: true,
  });
}

describe("palette freshness", () => {
  it("reports no differences for the applied conditions", () => {
    const source = fixture();

    expect(compare(source.configuration)).toEqual({
      sourceChanged: false,
      colorConditionsChanged: false,
      presentationChanged: false,
      invalidDrafts: false,
    });
  });

  it("detects a sample-kind change as presentation only", () => {
    const { configuration } = fixture();

    const next: ExperimentConfiguration = {
      ...configuration,

      presentation: {
        ...configuration.presentation,

        kind: configuration.presentation.kind === "button" ? "tag" : "button",
      },
    };

    expect(compare(next)).toEqual({
      sourceChanged: false,
      colorConditionsChanged: false,
      presentationChanged: true,
      invalidDrafts: false,
    });
  });

  it("detects content changes without invalidating color mathematics", () => {
    const { configuration } = fixture();

    const next: ExperimentConfiguration = {
      ...configuration,

      presentation: {
        ...configuration.presentation,

        content: {
          label: "Changed label",
          text: "Changed text",
        },
      },
    };

    expect(compare(next)).toEqual({
      sourceChanged: false,
      colorConditionsChanged: false,
      presentationChanged: true,
      invalidDrafts: false,
    });
  });

  it("detects typography changes as presentation only", () => {
    const { configuration } = fixture();

    const next: ExperimentConfiguration = {
      ...configuration,

      presentation: {
        ...configuration.presentation,

        typography: {
          ...configuration.presentation.typography,

          size: configuration.presentation.typography.size + 1,
        },
      },
    };

    expect(compare(next).presentationChanged).toBe(true);
    expect(compare(next).colorConditionsChanged).toBe(false);
  });

  it("detects geometry changes for the displayed kind", () => {
    const { configuration } = fixture();
    const kind = configuration.presentation.kind;

    const next: ExperimentConfiguration = {
      ...configuration,

      presentation: {
        ...configuration.presentation,

        geometry: {
          ...configuration.presentation.geometry,

          [kind]: {
            ...configuration.presentation.geometry[kind],

            sceneWidth:
              configuration.presentation.geometry[kind].sceneWidth + 1,
          },
        },
      },
    };

    expect(compare(next).presentationChanged).toBe(true);
    expect(compare(next).colorConditionsChanged).toBe(false);
  });

  it("ignores geometry changes for an inactive kind", () => {
    const { configuration } = fixture();

    const inactiveKind =
      configuration.presentation.kind === "button" ? "tag" : "button";

    const next: ExperimentConfiguration = {
      ...configuration,

      presentation: {
        ...configuration.presentation,

        geometry: {
          ...configuration.presentation.geometry,

          [inactiveKind]: {
            ...configuration.presentation.geometry[inactiveKind],

            sceneWidth:
              configuration.presentation.geometry[inactiveKind].sceneWidth + 1,
          },
        },
      },
    };

    expect(compare(next).presentationChanged).toBe(false);
  });

  it("ignores viewing state and interaction preference", () => {
    const { configuration } = fixture();

    const next: ExperimentConfiguration = {
      ...configuration,

      viewing: {
        state: "active",
        interactiveStates: !configuration.viewing.interactiveStates,
      },
    };

    expect(compare(next)).toEqual({
      sourceChanged: false,
      colorConditionsChanged: false,
      presentationChanged: false,
      invalidDrafts: false,
    });
  });

  it("ignores content-origin flags when visible content is unchanged", () => {
    const { configuration } = fixture();

    const next: ExperimentConfiguration = {
      ...configuration,

      presentation: {
        ...configuration.presentation,

        customLabel: !configuration.presentation.customLabel,
        customText: !configuration.presentation.customText,
      },
    };

    expect(palettePresentationKey(next)).toBe(
      palettePresentationKey(configuration),
    );
  });

  it("ignores the separate single-sample default background", () => {
    const { configuration } = fixture();

    const next: ExperimentConfiguration = {
      ...configuration,

      scene: {
        ...configuration.scene,
        background: parseHex("#ff00ff"),
      },
    };

    expect(compare(next)).toEqual({
      sourceChanged: false,
      colorConditionsChanged: false,
      presentationChanged: false,
      invalidDrafts: false,
    });
  });

  it("detects a concrete backdrop change as a color-condition change", () => {
    const { configuration } = fixture();

    const next: ExperimentConfiguration = {
      ...configuration,

      scene: {
        ...configuration.scene,
        backdrop: opaque([0.2, 0.3, 0.4]),
      },
    };

    expect(compare(next)).toEqual({
      sourceChanged: false,
      colorConditionsChanged: true,
      presentationChanged: false,
      invalidDrafts: false,
    });
  });

  it("detects model changes independently of presentation", () => {
    const { configuration } = fixture();

    const next: ExperimentConfiguration = {
      ...configuration,

      current: {
        ...configuration.current,

        model: {
          ...configuration.current.model,
          threshold: 0.55,
        },
      },
    };

    expect(compare(next).colorConditionsChanged).toBe(true);
    expect(compare(next).presentationChanged).toBe(false);
  });

  it("reports source changes separately", () => {
    const source = fixture();

    expect(
      comparePaletteFreshness({
        snapshot: source.snapshot,
        configuration: source.configuration,

        appliedSourceKey: "source-a",
        currentSourceKey: "source-b",

        experimentDraftsValid: true,
      }),
    ).toEqual({
      sourceChanged: true,
      colorConditionsChanged: false,
      presentationChanged: false,
      invalidDrafts: false,
    });
  });

  it("does not call an invalid source a confirmed source change", () => {
    const source = fixture();

    expect(
      comparePaletteFreshness({
        snapshot: source.snapshot,
        configuration: source.configuration,

        appliedSourceKey: "source-a",
        currentSourceKey: null,

        experimentDraftsValid: true,
      }),
    ).toEqual({
      sourceChanged: false,
      colorConditionsChanged: false,
      presentationChanged: false,
      invalidDrafts: true,
    });
  });

  it("keeps an invalid experiment draft separate from accepted data", () => {
    const source = fixture();

    expect(
      comparePaletteFreshness({
        snapshot: source.snapshot,
        configuration: source.configuration,

        appliedSourceKey: "source-a",
        currentSourceKey: "source-a",

        experimentDraftsValid: false,
      }),
    ).toEqual({
      sourceChanged: false,
      colorConditionsChanged: false,
      presentationChanged: false,
      invalidDrafts: true,
    });
  });

  it("clears differences when the current conditions return to the snapshot", () => {
    const source = fixture();

    const changed: ExperimentConfiguration = {
      ...source.configuration,

      presentation: {
        ...source.configuration.presentation,
        kind: "button",
      },

      current: {
        ...source.configuration.current,

        model: {
          ...source.configuration.current.model,
          threshold: 0.55,
        },
      },
    };

    expect(compare(changed).colorConditionsChanged).toBe(true);

    expect(compare(source.configuration)).toEqual({
      sourceChanged: false,
      colorConditionsChanged: false,
      presentationChanged: false,
      invalidDrafts: false,
    });
  });

  it("does not mutate configuration or snapshot", () => {
    const source = fixture();
    const before = structuredClone(source);

    comparePaletteFreshness({
      snapshot: source.snapshot,
      configuration: source.configuration,

      appliedSourceKey: "source-a",
      currentSourceKey: "source-b",

      experimentDraftsValid: false,
    });

    expect(source).toEqual(before);
  });
});
