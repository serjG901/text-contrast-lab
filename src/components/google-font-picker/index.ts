import "./google-font-picker.css";

import { GoogleFontPicker } from "./google-font-picker";

export { GoogleFontPicker };

export type {
  GoogleFontPickerLabels,
  GoogleFontPickerValue,
} from "./google-font-picker";

export function registerGoogleFontPicker(): void {
  if (!customElements.get("tcl-google-font-picker")) {
    customElements.define("tcl-google-font-picker", GoogleFontPicker);
  }
}
