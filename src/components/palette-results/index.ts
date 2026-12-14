import "./palette-result-row.css";
import "./palette-results.css";

import { PaletteResults } from "./palette-results";

export { PaletteResults };

export type {
  PaletteResultsLabels,
  PaletteResultsValue,
  PaletteTakeRequest,
} from "./palette-results";

export function registerPaletteResults(): void {
  const tagName = "tcl-palette-results";

  if (!customElements.get(tagName)) {
    customElements.define(tagName, PaletteResults);
  }
}
