import "./share-dialog.css";

import { ShareDialog } from "./share-dialog";

export { ShareDialog };

export type {
  ShareDialogLabels,
} from "./share-dialog";

export function registerShareDialog(): void {
  if (!customElements.get("tcl-share-dialog")) {
    customElements.define("tcl-share-dialog", ShareDialog);
  }
}