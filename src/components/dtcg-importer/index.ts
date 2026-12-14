import "./dtcg-importer.css";

import { DtcgImporter } from "./dtcg-importer";

export { DtcgImporter };

export type {
  DtcgImporterLabels,
  DtcgImporterOutcome,
  DtcgImporterRequestDetail,
  DtcgImportOwnerError,
} from "./dtcg-importer";

export function registerDtcgImporter(): void {
  const tagName = "tcl-dtcg-importer";

  if (!customElements.get(tagName)) {
    customElements.define(tagName, DtcgImporter);
  }
}
