import type { Scene, TextPolicy } from "../../domain/scene/scene";

import type { WeightedRGBModel } from "../../domain/models/weighted-rgb";

import type { TextPaints } from "../../domain/experiment/evaluate";

import { executeSceneCSS } from "./scene-runtime";

import type { CSSSceneExecution } from "./scene-runtime";

export type { CSSStateResult } from "./scene-runtime";

export type WeightedCSSSceneResult = CSSSceneExecution;

/**
 * Executes state preparation, composition and foreground
 * selection through the shared CSS scenario.
 *
 * Input is the original scene, not a JS-resolved composite.
 */
export function executeWeightedScene(
  scene: Scene,
  model: WeightedRGBModel,
  paints: TextPaints,
  policy: TextPolicy,
): WeightedCSSSceneResult {
  return executeSceneCSS(
    scene,
    {
      kind: "weighted",
      model,
      paints,
    },
    policy,
  );
}
