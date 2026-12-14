import { describe, expect, it } from "vitest";

import { opaque, parseHex } from "../colors/srgb";

import { createExperiment, defaultBackdrop } from "../experiment/configuration";

import type { ExperimentConfiguration } from "../experiment/configuration";

import { createPalette } from "./palette";

import { createPaletteSnapshot } from "./palette-snapshot";

import { takePaletteColor } from "./take-palette-color";

function fixture() {
  const initial = createExperiment(
    {
      label: "Current label",
      text: "Current sample text.",
    },
    defaultBackdrop(false),
  );

  const current: ExperimentConfiguration = {
    ...initial,

    current: {
      ...initial.current,

      model: {
        ...initial.current.model,
        threshold: 0.55,
      },
    },

    pinned: structuredClone(initial.current),

    presentation: {
      ...initial.presentation,
      kind: "button",
    },

    viewing: {
      state: "default",
      interactiveStates: true,
    },
  };

  const appliedConfiguration: ExperimentConfiguration = {
    ...initial,

    textPolicy: "recalculate",

    scene: {
      ...initial.scene,

      background: parseHex("#00ff00"),

      backdrop: opaque([0.2, 0.3, 0.4]),

      states: {
        hover: {
          kind: "shade",
          amount: -0.25,
        },

        active: {
          kind: "color",
          input: parseHex("#ff000040"),
        },
      },
    },

    current: {
      ...initial.current,

      model: {
        ...initial.current.model,
        threshold: 0.7,
      },
    },

    presentation: {
      ...initial.presentation,

      kind: "tag",

      content: {
        label: "Applied label",
        text: "Applied text.",
      },
    },

    viewing: {
      state: "active",
      interactiveStates: false,
    },
  };

  const colors = createPalette({
    kind: "custom",

    colors: [
      {
        id: "accent",
        name: "Accent",
        input: parseHex("#2080df80"),
        path: ["brand", "accent"],
      },

      {
        id: "transparent",
        name: "Transparent",
        input: parseHex("#12345600"),
      },
    ],
  });

  return {
    current,

    snapshot: createPaletteSnapshot(appliedConfiguration, colors),
  };
}

describe("take applied palette color", () => {
  it("uses the row background rather than the snapshot's manual background", () => {
    const { current, snapshot } = fixture();

    const result = takePaletteColor(current, snapshot, "accent", "hover");

    expect(result.scene.background).toEqual(snapshot.colors[0].input);

    expect(result.scene.background).not.toEqual(
      snapshot.configuration.scene.background,
    );

    expect(result.scene.background.color.alpha).toBe(128 / 255);
  });

  it("transfers concrete backdrop, state rules and text policy", () => {
    const { current, snapshot } = fixture();

    const result = takePaletteColor(current, snapshot, "accent", "hover");

    expect(result.scene.backdrop).toEqual(
      snapshot.configuration.scene.backdrop,
    );

    expect(result.scene.states).toEqual(snapshot.configuration.scene.states);

    expect(result.textPolicy).toBe("recalculate");
  });

  it("uses the explicitly supplied viewing state", () => {
    const { current, snapshot } = fixture();

    const result = takePaletteColor(current, snapshot, "accent", "hover");

    expect(current.viewing.state).toBe("default");
    expect(snapshot.configuration.viewing.state).toBe("active");

    expect(result.viewing.state).toBe("hover");
  });

  it("preserves current models, paints, presentation and interaction preference", () => {
    const { current, snapshot } = fixture();

    const result = takePaletteColor(current, snapshot, "accent", "hover");

    expect(result.current).toEqual(current.current);
    expect(result.pinned).toEqual(current.pinned);

    expect(result.presentation).toEqual(current.presentation);

    expect(result.viewing.interactiveStates).toBe(true);

    expect(result.current.model.threshold).toBe(0.55);
    expect(result.presentation.kind).toBe("button");
  });

  it("preserves a fully transparent source color", () => {
    const { current, snapshot } = fixture();

    const result = takePaletteColor(
      current,
      snapshot,
      "transparent",
      "default",
    );

    expect(result.scene.background.color.alpha).toBe(0);

    expect(result.scene.background.color.channels).toEqual(
      snapshot.colors[1].input.color.channels,
    );
  });

  it("returns independent configuration and scene data", () => {
    const { current, snapshot } = fixture();

    const result = takePaletteColor(current, snapshot, "accent", "default");

    expect(result.presentation).not.toBe(current.presentation);

    expect(result.current).not.toBe(current.current);

    expect(result.scene.background).not.toBe(snapshot.colors[0].input);

    expect(result.scene.background.color.channels).not.toBe(
      snapshot.colors[0].input.color.channels,
    );

    expect(result.scene.states).not.toBe(snapshot.configuration.scene.states);

    expect(result.scene.backdrop).not.toBe(
      snapshot.configuration.scene.backdrop,
    );
  });

  it("does not mutate current configuration or applied snapshot", () => {
    const source = fixture();
    const before = structuredClone(source);

    takePaletteColor(source.current, source.snapshot, "accent", "active");

    expect(source).toEqual(before);
  });

  it("rejects an unknown row without modifying inputs", () => {
    const source = fixture();
    const before = structuredClone(source);

    expect(() =>
      takePaletteColor(source.current, source.snapshot, "missing", "default"),
    ).toThrow("invalid-entry");

    expect(source).toEqual(before);
  });

  it("rejects an invalid viewing state at runtime", () => {
    const { current, snapshot } = fixture();

    expect(() =>
      takePaletteColor(current, snapshot, "accent", "invalid" as "default"),
    ).toThrow("invalid-palette-viewing-state");
  });
});
