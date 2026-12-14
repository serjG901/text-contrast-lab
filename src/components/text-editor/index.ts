import "./text-editor.css";

import { registerLocalFontPicker } from "../local-font-picker";

import { registerGoogleFontPicker } from "../google-font-picker";

import { TextEditor } from "./text-editor";

export { TextEditor };

export type {
  TextEditorData,
  TextEditorLabels,
  TextEditorValue,
  TextChangeDetail,
  TextEditorFontResource,
} from "./text-editor";

export function registerTextEditor(): void {
  registerLocalFontPicker();
  registerGoogleFontPicker();

  if (!customElements.get("tcl-text-editor")) {
    customElements.define("tcl-text-editor", TextEditor);
  }
}
