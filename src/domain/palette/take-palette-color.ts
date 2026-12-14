import { copyConfiguration } from "../experiment/configuration";

import type { ExperimentConfiguration } from "../experiment/configuration";

import type { State } from "../scene/scene";

import { sceneForPaletteColor } from "./palette-snapshot";

import type { PaletteSnapshot } from "./palette-snapshot";

/**
 * Transfer one applied palette row's color conditions
 * to the current single-sample experiment.
 *
 * Transferred:
 * - default background, including alpha;
 * - concrete opaque backdrop;
 * - hover/active background settings;
 * - text-selection policy;
 * - explicitly selected palette viewing state.
 *
 * Preserved from the current experiment:
 * - current and pinned models and paints;
 * - sample kind, content, typography and geometry;
 * - interactive-state preference.
 *
 * Does not mutate either input or apply/change the palette.
 * Backdrop editor mode and focus are application responsibilities.
 */
export function takePaletteColor(
  current: ExperimentConfiguration,
  snapshot: PaletteSnapshot,
  colorId: string,
  viewingState: State,
): ExperimentConfiguration {
  if (
    viewingState !== "default" &&
    viewingState !== "hover" &&
    viewingState !== "active"
  ) {
    throw new Error("invalid-palette-viewing-state");
  }

  const configuration = copyConfiguration(current);

  const scene = sceneForPaletteColor(snapshot, colorId);

  return {
    ...configuration,

    scene,
    textPolicy: snapshot.configuration.textPolicy,

    viewing: {
      ...configuration.viewing,
      state: viewingState,
    },
  };
}
