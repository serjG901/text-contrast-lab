import "./model-editor.css";

import { ModelEditor } from "./model-editor";

export { ModelEditor };

export type {
  ModelEditorLabels,
  ModelEditorValue,
  ModelChangeDetail,
  ModelAction,
} from "./model-editor";

export function registerModelEditor(): void {
  if (!customElements.get("tcl-model-editor")) {
    customElements.define("tcl-model-editor", ModelEditor);
  }
}
