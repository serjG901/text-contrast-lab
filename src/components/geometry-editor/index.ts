import "./geometry-editor.css";

import { GeometryEditor } from "./geometry-editor";

export { GeometryEditor };

export type {
  GeometryEditorLabels,
  GeometryEditorValue,
  GeometryChangeDetail,
  GeometryValidityDetail,
} from "./geometry-editor";

export function registerGeometryEditor(): void {
  if (!customElements.get("tcl-geometry-editor")) {
    customElements.define("tcl-geometry-editor", GeometryEditor);
  }
}
