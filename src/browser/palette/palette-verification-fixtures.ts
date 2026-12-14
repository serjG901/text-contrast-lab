import { opaque, srgb, toCSS } from "../../domain/colors/srgb";

import type { OpaqueSRGB } from "../../domain/colors/srgb";

import { createExperiment } from "../../domain/experiment/configuration";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import { createPalette } from "../../domain/palette/palette";

import type { PaletteColor } from "../../domain/palette/palette";

import { createPaletteSnapshot } from "../../domain/palette/palette-snapshot";

import type { PaletteSnapshot } from "../../domain/palette/palette-snapshot";

import type { State, TextPolicy } from "../../domain/scene/scene";

import type { TextBranch } from "../../domain/models/weighted-rgb";

import type { PaletteColumnId } from "./evaluate-palette";

export interface PaletteAnalyticalExpectation {
  readonly colorId: string;
  readonly column: PaletteColumnId;
  readonly state: State;

  /**
   * Explicit expected coordinates for an analytically simple case.
   * Not calculated by resolveScene() or evaluateWeightedReference().
   */
  readonly background: OpaqueSRGB;

  readonly foreground?: OpaqueSRGB;
  readonly branch?: TextBranch;
  readonly selectionState?: State;
}

export interface PaletteVerificationFixture {
  readonly id: string;
  readonly snapshot: PaletteSnapshot;
  readonly expectations: readonly PaletteAnalyticalExpectation[];
}

interface ColorFixture {
  readonly id: string;
  readonly channels: readonly [number, number, number];
  readonly alpha: number;
}

const COLORS: readonly ColorFixture[] = [
  {
    id: "black",
    channels: [0, 0, 0],
    alpha: 1,
  },
  {
    id: "white",
    channels: [1, 1, 1],
    alpha: 1,
  },
  {
    id: "red",
    channels: [1, 0, 0],
    alpha: 1,
  },
  {
    id: "green",
    channels: [0, 1, 0],
    alpha: 1,
  },
  {
    id: "blue",
    channels: [0, 0, 1],
    alpha: 1,
  },
  {
    id: "cyan",
    channels: [0, 1, 1],
    alpha: 1,
  },
  {
    id: "magenta",
    channels: [1, 0, 1],
    alpha: 1,
  },
  {
    id: "yellow",
    channels: [1, 1, 0],
    alpha: 1,
  },
  {
    id: "precise",
    channels: [0.123456789, 0.456789123, 0.876543219],
    alpha: 1,
  },
  {
    id: "midpoint",
    channels: [0.5, 0.5, 0.5],
    alpha: 1,
  },
  {
    id: "below-midpoint",
    channels: [0.499, 0.499, 0.499],
    alpha: 1,
  },
  {
    id: "above-midpoint",
    channels: [0.501, 0.501, 0.501],
    alpha: 1,
  },

  /*
   * These entries fall in the second batch when BATCH_SIZE is 12.
   */
  {
    id: "transparent",
    channels: [0.8, 0.1, 0.7],
    alpha: 0,
  },
  {
    id: "half-black",
    channels: [0, 0, 0],
    alpha: 0.5,
  },
  {
    id: "fractional-alpha",
    channels: [0.123456789, 0.5, 1],
    alpha: 0.37,
  },
];

function colors(): PaletteColor[] {
  return createPalette({
    kind: "custom",

    colors: COLORS.map((entry) => {
      const color = srgb(entry.channels, entry.alpha);

      return {
        id: entry.id,
        name: entry.id,

        input: {
          notation: toCSS(color),
          color,
        },
      };
    }),
  });
}

function baseConfiguration(
  backdrop: OpaqueSRGB,
  textPolicy: TextPolicy,
): ExperimentConfiguration {
  const initial = createExperiment(
    {
      label: "Diagnostic",
      text: "Palette execution diagnostic.",
    },
    backdrop,
  );

  return {
    ...initial,

    textPolicy,

    scene: {
      ...initial.scene,

      states: {
        hover: { kind: "default" },
        active: { kind: "default" },
      },
    },

    current: {
      ...initial.current,

      model: {
        ...initial.current.model,
        threshold: 0.5,
      },

      paints: {
        light: opaque([1, 1, 1]),
        dark: opaque([0, 0, 0]),
      },
    },

    pinned: null,
  };
}

function fixture(
  id: string,
  configuration: ExperimentConfiguration,
  expectations: readonly PaletteAnalyticalExpectation[] = [],
): PaletteVerificationFixture {
  return {
    id,

    snapshot: createPaletteSnapshot(configuration, colors()),

    expectations,
  };
}

function defaultEndpoints(): PaletteAnalyticalExpectation[] {
  return [
    {
      colorId: "black",
      column: "current",
      state: "default",

      background: opaque([0, 0, 0]),
      foreground: opaque([1, 1, 1]),

      branch: "light",
      selectionState: "default",
    },
    {
      colorId: "white",
      column: "current",
      state: "default",

      background: opaque([1, 1, 1]),
      foreground: opaque([0, 0, 0]),

      branch: "dark",
      selectionState: "default",
    },
  ];
}

/**
 * Small deterministic diagnostic suite.
 *
 * General comparisons use the independent JS reference.
 * Analytical expectations below deliberately use explicit constants.
 *
 * Midpoint and nearby colors are included as boundary probes,
 * but no blanket CSS agreement is presumed for them.
 */
export function paletteVerificationFixtures(): readonly PaletteVerificationFixture[] {
  const white = opaque([1, 1, 1]);
  const black = opaque([0, 0, 0]);

  const whiteBackdrop = baseConfiguration(white, "preserve-default");

  const blackBackdrop = baseConfiguration(black, "recalculate");

  const shadeBase = baseConfiguration(
    opaque([0.2, 0.3, 0.4]),
    "preserve-default",
  );

  const shaded: ExperimentConfiguration = {
    ...shadeBase,

    scene: {
      ...shadeBase.scene,

      states: {
        hover: {
          kind: "shade",
          amount: -0.25,
        },

        active: {
          kind: "shade",
          amount: 0.25,
        },
      },
    },
  };

  const explicitBase = baseConfiguration(white, "preserve-default");

  const explicitPreserve: ExperimentConfiguration = {
    ...explicitBase,

    scene: {
      ...explicitBase.scene,

      states: {
        hover: {
          kind: "color",

          input: {
            notation: "diagnostic opaque white",
            color: srgb([1, 1, 1]),
          },
        },

        active: {
          kind: "color",

          input: {
            notation: "diagnostic half-transparent black",
            color: srgb([0, 0, 0], 0.5),
          },
        },
      },
    },
  };

  const explicitRecalculate: ExperimentConfiguration = {
    ...explicitPreserve,
    textPolicy: "recalculate",
  };

  const customBase = baseConfiguration(
    opaque([0.35, 0.45, 0.55]),
    "recalculate",
  );

  const sharedPaint = opaque([0.4, 0.3, 0.2]);

  const customPaints: ExperimentConfiguration = {
    ...customBase,

    current: {
      ...customBase.current,

      paints: {
        light: opaque([0.9, 0.8, 0.7]),
        dark: opaque([0.1, 0.2, 0.3]),
      },
    },

    pinned: {
      model: {
        ...customBase.current.model,
        threshold: 0.55,
      },

      paints: {
        light: sharedPaint,
        dark: sharedPaint,
      },
    },
  };

  return [
    fixture("default-states-white-backdrop-preserve", whiteBackdrop, [
      ...defaultEndpoints(),

      {
        colorId: "transparent",
        column: "native",
        state: "default",
        background: white,
      },

      {
        colorId: "transparent",
        column: "current",
        state: "default",

        background: white,
        foreground: black,

        branch: "dark",
        selectionState: "default",
      },

      {
        colorId: "half-black",
        column: "current",
        state: "default",

        background: opaque([0.5, 0.5, 0.5]),
      },
    ]),

    fixture("default-states-black-backdrop-recalculate", blackBackdrop, [
      ...defaultEndpoints(),

      {
        colorId: "transparent",
        column: "native",
        state: "default",
        background: black,
      },

      {
        colorId: "transparent",
        column: "current",
        state: "default",

        background: black,
        foreground: white,

        branch: "light",
        selectionState: "default",
      },
    ]),

    fixture("independent-shades-preserve", shaded, [
      {
        colorId: "white",
        column: "current",
        state: "hover",

        background: opaque([0.75, 0.75, 0.75]),
        foreground: black,

        branch: "dark",
        selectionState: "default",
      },

      {
        colorId: "black",
        column: "current",
        state: "active",

        background: opaque([0.25, 0.25, 0.25]),
        foreground: white,

        branch: "light",
        selectionState: "default",
      },
    ]),

    fixture("explicit-states-preserve", explicitPreserve, [
      {
        colorId: "black",
        column: "current",
        state: "hover",

        background: white,
        foreground: white,

        branch: "light",
        selectionState: "default",
      },

      {
        colorId: "black",
        column: "current",
        state: "active",

        background: opaque([0.5, 0.5, 0.5]),
        foreground: white,

        branch: "light",
        selectionState: "default",
      },
    ]),

    fixture("explicit-states-recalculate", explicitRecalculate, [
      {
        colorId: "black",
        column: "current",
        state: "hover",

        background: white,
        foreground: black,

        branch: "dark",
        selectionState: "hover",
      },

      {
        colorId: "black",
        column: "current",
        state: "active",

        background: opaque([0.5, 0.5, 0.5]),
        selectionState: "active",
      },
    ]),

    fixture("custom-and-identical-paints", customPaints, [
      {
        colorId: "black",
        column: "current",
        state: "default",

        background: black,
        foreground: opaque([0.9, 0.8, 0.7]),

        branch: "light",
        selectionState: "default",
      },

      {
        colorId: "white",
        column: "current",
        state: "default",

        background: white,
        foreground: opaque([0.1, 0.2, 0.3]),

        branch: "dark",
        selectionState: "default",
      },

      {
        colorId: "black",
        column: "pinned",
        state: "default",

        background: black,
        foreground: sharedPaint,

        branch: "light",
        selectionState: "default",
      },

      {
        colorId: "white",
        column: "pinned",
        state: "default",

        background: white,
        foreground: sharedPaint,

        branch: "dark",
        selectionState: "default",
      },
    ]),
  ];
}
