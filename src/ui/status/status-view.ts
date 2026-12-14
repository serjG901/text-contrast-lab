import "./status.css";

import type { StatusPresentation, StatusTone } from "./status";

const MARKERS: Record<StatusTone, string> = {
  neutral: "",
  loading: "…",
  success: "✓",
  warning: "!",
  error: "×",
};

/**
 * Presentation helper for an existing status container.
 *
 * Owns the container's child content.
 * Does not own:
 * - message lifetime;
 * - timers;
 * - focus;
 * - live-region semantics;
 * - the operation producing the status.
 */
export class StatusView {
  private readonly markerElement = document.createElement("span");

  private readonly messageElement = document.createElement("span");

  private current: StatusPresentation | null = null;
  private disposed = false;

  constructor(private readonly containerElement: HTMLElement) {
    this.containerElement.classList.add("tcl-status");

    this.markerElement.className = "tcl-status__marker";
    this.markerElement.setAttribute("aria-hidden", "true");
    this.markerElement.hidden = true;

    this.messageElement.className = "tcl-status__message";

    /*
     * The supplied container is dedicated to this message.
     * Existing controls or unrelated content must not be placed in it.
     */
    this.containerElement.replaceChildren(
      this.markerElement,
      this.messageElement,
    );
  }

  set(value: StatusPresentation | null): void {
    this.assertActive();

    /*
     * Owners may assign their container class during initialization,
     * after StatusView has been constructed.
     *
     * Restore the helper's class before the equality check,
     * including when the message itself has not changed.
     */
    this.containerElement.classList.add("tcl-status");

    const next = value && value.message !== "" ? value : null;

    /*
     * Avoid repeated DOM mutations and duplicate announcements
     * when ordinary application rendering supplies the same status.
     */
    if (
      next?.tone === this.current?.tone &&
      next?.message === this.current?.message
    ) {
      return;
    }

    this.current = next ? { ...next } : null;

    if (!next) {
      this.containerElement.removeAttribute("data-status-tone");

      this.markerElement.textContent = "";
      this.markerElement.hidden = true;
      this.messageElement.textContent = "";

      return;
    }

    const marker = MARKERS[next.tone];

    this.containerElement.dataset.statusTone = next.tone;

    this.markerElement.textContent = marker;
    this.markerElement.hidden = marker === "";

    this.messageElement.textContent = next.message;
  }

  /**
   * Detaches helper-owned presentation.
   * Does not remove the container or its accessibility attributes.
   */
  dispose(): void {
    if (this.disposed) return;

    this.markerElement.remove();
    this.messageElement.remove();

    this.containerElement.classList.remove("tcl-status");
    this.containerElement.removeAttribute("data-status-tone");

    this.current = null;
    this.disposed = true;
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Status view has been disposed");
    }
  }
}
