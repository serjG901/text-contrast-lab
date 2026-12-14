const DISCLOSURE_SELECTORS = [
  ".tcl-scene-editor__background",
  ".tcl-scene-editor__states",
  ".tcl-geometry-editor__details",
  ".tcl-text-editor__details",
  ".tcl-model-editor__paints",
].join(", ");

export interface DisclosureStatusController {
  refresh(errorLabel: string): void;
  dispose(): void;
}

function hasActiveInvalidField(details: HTMLDetailsElement): boolean {
  return Array.from(
    details.querySelectorAll<HTMLElement>('[aria-invalid="true"]'),
  ).some((field) => {
    /*
     * Closing details is not the same as disabling its settings.
     * Only explicit hidden/inert/disabled state excludes a field.
     */
    if (field.closest("[hidden], [inert]")) {
      return false;
    }

    if (field.matches(":disabled")) {
      return false;
    }

    return true;
  });
}

/**
 * Reflects existing editor validation in disclosure summaries.
 *
 * Does not decide whether an experiment or export is valid.
 * That remains the responsibility of editor contracts.
 */
export function createDisclosureStatus(
  root: HTMLElement,
): DisclosureStatusController {
  const markers = new Map<HTMLDetailsElement, HTMLSpanElement>();

  let currentLabel = "";
  let disposed = false;
  let scheduled = false;

  function refreshMarkers(): void {
    if (disposed) return;

    const detailsElements =
      root.querySelectorAll<HTMLDetailsElement>(DISCLOSURE_SELECTORS);

    const active = new Set(detailsElements);

    for (const [details, marker] of markers) {
      if (!active.has(details)) {
        marker.remove();
        markers.delete(details);
      }
    }

    for (const details of detailsElements) {
      const summary = details.querySelector<HTMLElement>(":scope > summary");

      if (!summary) continue;

      let marker = markers.get(details);

      if (!marker) {
        marker = document.createElement("span");
        marker.className = "tcl-disclosure-status";
        markers.set(details, marker);
      }

      /*
       * Editor localization may replace summary.textContent.
       * Reattach our marker without replacing the summary.
       */
      if (marker.parentElement !== summary) {
        summary.append(marker);
      }

      const invalid = hasActiveInvalidField(details);
      const shouldHide = !invalid;

      /*
       * Avoid generating an attribute mutation when the state
       * is already correct.
       */
      if (marker.hidden !== shouldHide) {
        marker.hidden = shouldHide;
      }

      if (marker.textContent !== currentLabel) {
        marker.textContent = currentLabel;
      }
    }
  }

  function scheduleRefresh(): void {
    if (scheduled || disposed) return;

    scheduled = true;

    queueMicrotask(() => {
      scheduled = false;
      refreshMarkers();
    });
  }

  const observer = new MutationObserver((records) => {
    const hasRelevantMutation = records.some((record) => {
      const target = record.target;

      /*
       * Our status markers do not determine field validity.
       * Their own hidden updates must not trigger another pass.
       */
      return !(
        target instanceof Element &&
        target.classList.contains("tcl-disclosure-status")
      );
    });

    if (hasRelevantMutation) {
      scheduleRefresh();
    }
  });

  /*
   * Do not observe childList: the helper's own marker updates
   * must not produce a self-triggering observation loop.
   *
   * New elements and translated summaries are handled by
   * the explicit refresh() call after application rendering.
   */
  observer.observe(root, {
    subtree: true,
    attributes: true,
    attributeFilter: ["aria-invalid", "hidden", "disabled", "inert"],
  });

  return {
    refresh(errorLabel) {
      if (disposed) return;

      currentLabel = errorLabel;
      refreshMarkers();
    },

    dispose() {
      if (disposed) return;

      disposed = true;
      observer.disconnect();

      for (const marker of markers.values()) {
        marker.remove();
      }

      markers.clear();
    },
  };
}
