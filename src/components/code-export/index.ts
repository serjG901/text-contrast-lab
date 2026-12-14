import "./code-export.css";

import { CodeExport } from "./code-export";

export { CodeExport };

export type {
  CodeExportLabels,
  CodeExportValue,
  ExportArtifact,
  ExportVerificationRequest,
  ExportVerification,
} from "./code-export";

export function registerCodeExport(): void {
  if (!customElements.get("tcl-code-export")) {
    customElements.define("tcl-code-export", CodeExport);
  }
}
