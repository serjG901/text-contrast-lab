import "./scene-editor.css";

import { SceneEditor } from "./scene-editor";

export { SceneEditor };

export type {
  BackdropMode,
  SceneEditorValue,
  SceneEditorLabels,
  SceneChangeDetail,
} from "./scene-editor";

export function registerSceneEditor(): void {
  if (!customElements.get("tcl-scene-editor")) {
    customElements.define("tcl-scene-editor", SceneEditor);
  }
}
