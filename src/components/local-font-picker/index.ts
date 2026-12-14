import "./local-font-picker.css";

import { LocalFontPicker } from "./local-font-picker";

export { LocalFontPicker };

export type {
  LocalFontPickerLabels,
  LocalFontPickerValue,
  LocalFontLoadRequest,
} from "./local-font-picker";

export function registerLocalFontPicker(): void {
  if (!customElements.get("tcl-local-font-picker")) {
    customElements.define("tcl-local-font-picker", LocalFontPicker);
  }
}
