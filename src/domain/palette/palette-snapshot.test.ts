import { describe, expect, it } from "vitest";

import { opaque, parseHex } from "../colors/srgb";

import { createExperiment, defaultBackdrop } from "../experiment/configuration";

import { createPalette } from "./palette";

import {
  createPaletteSnapshot,
  paletteColorKey,
  sceneForPaletteColor,
} from "./palette-snapshot";

function configuration() {
  return createExperiment(
    {
      label: "Продукты",
      text: "Текстовый образец.",
    },
    defaultBackdrop(false),
  );
}

function colors() {
  return createPalette({
    kind: "custom",

    colors: [
      {
        id: "primary",
        name: "Primary",
        input: parseHex("#2080df80"),
      },

      {
        id: "accent",
        name: "Accent",
        input: parseHex("#df2080"),
      },
    ],
  });
}

describe("palette snapshot", () => {
  it("captures independent configuration and color data", () => {
    const inputConfiguration = configuration();
    const inputColors = colors();

    const snapshot = createPaletteSnapshot(inputConfiguration, inputColors);

    expect(snapshot.configuration).toEqual(inputConfiguration);
    expect(snapshot.colors).toEqual(inputColors);

    expect(snapshot.configuration).not.toBe(inputConfiguration);
    expect(snapshot.colors).not.toBe(inputColors);

    expect(snapshot.colors[0].input.color.channels).not.toBe(
      inputColors[0].input.color.channels,
    );
  });

  it("keeps each entry's alpha", () => {
    const snapshot = createPaletteSnapshot(configuration(), colors());

    expect(snapshot.colors[0].input.color.alpha).toBe(128 / 255);
    expect(snapshot.colors[1].input.color.alpha).toBe(1);
  });

  it("rejects empty input", () => {
    expect(() => createPaletteSnapshot(configuration(), [])).toThrow(
      "empty-palette",
    );
  });

  it("rejects duplicate identities", () => {
    const entries = colors();

    expect(() =>
      createPaletteSnapshot(configuration(), [entries[0], entries[0]]),
    ).toThrow("duplicate-id");
  });

  it("builds a row scene by replacing only the default background", () => {
    const initial = configuration();

    const configured = {
      ...initial,

      scene: {
        ...initial.scene,

        backdrop: opaque([0.2, 0.3, 0.4]),

        states: {
          hover: {
            kind: "shade" as const,
            amount: -0.3,
          },

          active: {
            kind: "color" as const,
            input: parseHex("#ff000040"),
          },
        },
      },
    };

    const snapshot = createPaletteSnapshot(configured, colors());

    const scene = sceneForPaletteColor(snapshot, "primary");

    expect(scene.background).toEqual(snapshot.colors[0].input);

    expect(scene.backdrop).toEqual(configured.scene.backdrop);

    expect(scene.states).toEqual(configured.scene.states);

    expect(scene.background).not.toBe(snapshot.colors[0].input);
    expect(scene.states).not.toBe(snapshot.configuration.scene.states);
  });

  it("rejects an unknown row identity", () => {
    const snapshot = createPaletteSnapshot(configuration(), colors());

    expect(() => sceneForPaletteColor(snapshot, "missing")).toThrow(
      "invalid-entry",
    );
  });
});

describe("palette color-calculation key", () => {
  it("is reproducible", () => {
    const input = configuration();
    const entries = colors();

    expect(paletteColorKey(input, entries)).toBe(
      paletteColorKey(structuredClone(input), structuredClone(entries)),
    );
  });

  it("does not depend on typography or viewing state", () => {
    const initial = configuration();
    const entries = colors();

    const modified = {
      ...initial,

      presentation: {
        ...initial.presentation,

        typography: {
          ...initial.presentation.typography,
          size: 32,
          alignment: "center" as const,
        },
      },

      viewing: {
        state: "hover" as const,
        interactiveStates: true,
      },
    };

    expect(paletteColorKey(initial, entries)).toBe(
      paletteColorKey(modified, entries),
    );
  });

  it("does not depend on the separate single-sample background", () => {
    const initial = configuration();
    const entries = colors();

    expect(
      paletteColorKey(
        {
          ...initial,

          scene: {
            ...initial.scene,
            background: parseHex("#00ff00"),
          },
        },
        entries,
      ),
    ).toBe(paletteColorKey(initial, entries));
  });

  it("does not recalculate colors merely because a name changed", () => {
    const initial = configuration();
    const entries = colors();

    const renamed = entries.map((entry) => ({
      ...entry,
      name: entry.name + " renamed",
    }));

    expect(paletteColorKey(initial, renamed)).toBe(
      paletteColorKey(initial, entries),
    );
  });

  it("changes when the backdrop changes", () => {
    const initial = configuration();
    const entries = colors();

    expect(
      paletteColorKey(
        {
          ...initial,

          scene: {
            ...initial.scene,
            backdrop: opaque([0, 0, 0]),
          },
        },
        entries,
      ),
    ).not.toBe(paletteColorKey(initial, entries));
  });

  it("changes when model parameters change", () => {
    const initial = configuration();
    const entries = colors();

    expect(
      paletteColorKey(
        {
          ...initial,

          current: {
            ...initial.current,

            model: {
              ...initial.current.model,
              threshold: 0.55,
            },
          },
        },
        entries,
      ),
    ).not.toBe(paletteColorKey(initial, entries));
  });

  it("changes when an entry's alpha changes", () => {
    const initial = configuration();
    const entries = colors();

    const changed = entries.map((entry, index) =>
      index === 0
        ? {
            ...entry,

            input: {
              ...entry.input,

              color: {
                ...entry.input.color,
                alpha: 0.2,
              },
            },
          }
        : entry,
    );

    expect(paletteColorKey(initial, changed)).not.toBe(
      paletteColorKey(initial, entries),
    );
  });
});
