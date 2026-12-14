import "./confirm-dialog.css";

import { ConfirmDialog } from "./confirm-dialog";

export { ConfirmDialog };

export type { ConfirmationContent } from "./confirm-dialog";

export function registerConfirmDialog(): void {
  if (!customElements.get("tcl-confirm-dialog")) {
    customElements.define("tcl-confirm-dialog", ConfirmDialog);
  }
}
