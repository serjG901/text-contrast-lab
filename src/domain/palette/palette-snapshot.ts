import { copyColor, toCSS } from "../colors/srgb";

import { copyConfiguration } from "../experiment/configuration";

import type { ExperimentConfiguration } from "../experiment/configuration";

import type { Scene } from "../scene/scene";

import { copyPalettePath, MAX_PALETTE_COLORS, PaletteError } from "./palette";

import type { PaletteColor } from "./palette";

export interface PaletteSnapshot {
  readonly version: 1;

  /**
   * Complete accepted conditions at the time Apply was pressed.
   * Not a reference to the live editor.
   */
  readonly configuration: ExperimentConfiguration;

  readonly colors: readonly PaletteColor[];

  /**
   * Identity of color-computation inputs.
   *
   * Not a cryptographic hash.
   * Not intended as a public URL representation.
   */
  readonly colorKey: string;
}

function copyPaletteColors(colors: readonly PaletteColor[]): PaletteColor[] {
  if (colors.length === 0) {
    throw new PaletteError("empty-palette");
  }

  if (colors.length > MAX_PALETTE_COLORS) {
    throw new PaletteError("too-many-colors");
  }

  const ids = new Set<string>();

  return colors.map((entry) => {
    if (
      typeof entry.id !== "string" ||
      entry.id.trim() === "" ||
      entry.id.length > 100 ||
      typeof entry.name !== "string" ||
      Array.from(entry.name).length > 100 ||
      (entry.role !== "color" && entry.role !== "reference") ||
      typeof entry.input.notation !== "string" ||
      entry.input.notation.length > 2048
    ) {
      throw new PaletteError("invalid-entry");
    }

    if (ids.has(entry.id)) {
      throw new PaletteError("duplicate-id");
    }

    ids.add(entry.id);

    const path = copyPalettePath(entry.path);

    return {
      id: entry.id,
      name: entry.name,
      role: entry.role,

      input: {
        notation: entry.input.notation,
        color: copyColor(entry.input.color),
      },

      ...(path === undefined ? {} : { path }),
    };
  });
}

/**
 * Color-calculation identity.
 *
 * Excluded:
 * - text and typography;
 * - geometry and shadow;
 * - selected viewing state;
 * - pointer interaction;
 * - names and original color notation;
 * - original token paths.
 *
 * All three color states are calculated together.
 *
 * The sample's single default background is excluded because
 * each palette entry supplies its own default background.
 */
export function paletteColorKey(
  configuration: ExperimentConfiguration,
  colors: readonly PaletteColor[],
): string {
  return JSON.stringify({
    pipeline: "tcl-css-scene-v2",

    backdrop: configuration.scene.backdrop,

    states: {
      hover:
        configuration.scene.states.hover.kind === "color"
          ? {
              kind: "color",
              color: configuration.scene.states.hover.input.color,
            }
          : configuration.scene.states.hover,

      active:
        configuration.scene.states.active.kind === "color"
          ? {
              kind: "color",
              color: configuration.scene.states.active.input.color,
            }
          : configuration.scene.states.active,
    },

    textPolicy: configuration.textPolicy,

    current: configuration.current,
    pinned: configuration.pinned,

    colors: colors.map((entry) => ({
      id: entry.id,
      color: toCSS(entry.input.color),
    })),
  });
}

/**
 * Capture accepted inputs before starting asynchronous evaluation.
 *
 * This is an internal typed boundary, not a parser for arbitrary JSON.
 */
export function createPaletteSnapshot(
  configuration: ExperimentConfiguration,
  colors: readonly PaletteColor[],
): PaletteSnapshot {
  const acceptedConfiguration = copyConfiguration(configuration);
  const acceptedColors = copyPaletteColors(colors);

  return {
    version: 1,

    configuration: acceptedConfiguration,
    colors: acceptedColors,

    colorKey: paletteColorKey(acceptedConfiguration, acceptedColors),
  };
}

/**
 * Resolve the source scene for one palette entry.
 *
 * Uses the same Scene contract as the single sample.
 * No composition or foreground selection happens here.
 *
 * Returns independent data so a caller cannot change the snapshot
 * through the returned scene.
 *
 * Token provenance remains on the palette entry, not on Scene.
 */
export function sceneForPaletteColor(
  snapshot: PaletteSnapshot,
  colorId: string,
): Scene {
  const entry = snapshot.colors.find((color) => color.id === colorId);

  if (!entry) {
    throw new PaletteError("invalid-entry");
  }

  return {
    backdrop: structuredClone(snapshot.configuration.scene.backdrop),

    background: {
      notation: entry.input.notation,
      color: copyColor(entry.input.color),
    },

    states: structuredClone(snapshot.configuration.scene.states),
  };
}
