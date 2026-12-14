import type { Scene, TextPolicy } from "../../domain/scene/scene";

import { executeSceneCSS } from "./scene-runtime";

import type { CSSSceneExecution } from "./scene-runtime";

export interface NativeCSSSceneResult extends CSSSceneExecution {
  readonly implementation: "browser-contrast-color";
}

/**
 * Uses the actual browser contrast-color().
 *
 * The opaque selection background is composed in CSS
 * from the original scene and the known backdrop.
 *
 * No custom paint transformation and no JS simulation.
 */
export function executeNativeScene(
  scene: Scene,
  policy: TextPolicy,
): NativeCSSSceneResult {
  return {
    ...executeSceneCSS(scene, { kind: "native" }, policy),

    implementation: "browser-contrast-color",
  };
}
