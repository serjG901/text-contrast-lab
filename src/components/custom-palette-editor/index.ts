import "./custom-palette-editor.css";

import { CustomPaletteEditor } from "./custom-palette-editor";

export { CustomPaletteEditor };

export type {
  CustomPaletteLabels,
  CustomPaletteDraftDetail,
} from "./custom-palette-editor";

export function registerCustomPaletteEditor(): void {
  if (!customElements.get("tcl-custom-palette-editor")) {
    customElements.define("tcl-custom-palette-editor", CustomPaletteEditor);
  }
}
