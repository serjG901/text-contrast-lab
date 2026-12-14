import "./palette-generator.css";

import { PaletteGenerator } from "./palette-generator";

export { PaletteGenerator };

export type {
  GeneratorDefinition,
  GeneratorDraftDetail,
  PaletteGeneratorLabels,
} from "./palette-generator";

export function registerPaletteGenerator(): void {
  if (!customElements.get("tcl-palette-generator")) {
    customElements.define("tcl-palette-generator", PaletteGenerator);
  }
}
