import type { PaletteFixedArtifact } from "../../app/palette/palette-export-session";

import type { PaletteDynamicExport } from "../../exporters/palette/export-dynamic-rule";

import { StatusView } from "../../ui/status/status-view";

import { ExportMappingView } from "./export-mapping-view";

import type { ExportMappingViewLabels } from "./export-mapping-view";

export interface ExportArtifactViewLabels {
  readonly code: string;
  readonly example: string;

  readonly copy: string;
  readonly download: string;
  readonly downloadMapping: string;

  readonly copied: string;
  readonly manualCopy: string;
  readonly downloadFailed: string;

  readonly mapping: ExportMappingViewLabels;
}

export type PaletteDisplayedArtifact =
  | PaletteFixedArtifact
  | {
      readonly kind: "dynamic";
      readonly artifact: PaletteDynamicExport;
    };

type Feedback = "copied" | "manualCopy" | "downloadFailed" | null;

interface DownloadContent {
  readonly content: string;
  readonly mime: "text/css" | "application/json";
  readonly filename: string;
}

function button(): HTMLButtonElement {
  const element = document.createElement("button");

  element.type = "button";
  element.classList.add("button");

  return element;
}

function codeRegion(): {
  readonly pre: HTMLPreElement;
  readonly code: HTMLElement;
} {
  const pre = document.createElement("pre");
  pre.classList.add("tcl-palette-export__code");
  pre.tabIndex = 0;
  pre.setAttribute("translate", "no");

  const code = document.createElement("code");
  code.setAttribute("translate", "no");

  pre.append(code);

  return { pre, code };
}

function artifactText(value: PaletteDisplayedArtifact): string {
  switch (value.kind) {
    case "css":
      return value.artifact.css;

    case "json":
      return value.artifact.json;

    case "dynamic": {
      const exported = value.artifact;

      return exported.format === "css-color-functions"
        ? `${exported.artifact.css}\n/* Usage example */\n${exported.artifact.exampleCSS}\n`
        : exported.artifact.css;
    }
  }
}

function exampleText(value: PaletteDisplayedArtifact): string | null {
  return value.kind === "css" ? value.artifact.exampleCSS : null;
}

function downloadContent(
  value: PaletteDisplayedArtifact,
  mapping: boolean,
): DownloadContent | null {
  if (mapping) {
    if (value.kind !== "css") return null;

    return {
      content: value.artifact.mappingJSON,
      mime: "application/json",
      filename: "text-contrast-palette.mapping.json",
    };
  }

  switch (value.kind) {
    case "css":
      return {
        content: value.artifact.css,
        mime: "text/css",
        filename: "text-contrast-palette.css",
      };

    case "json":
      return {
        content: value.artifact.json,
        mime: "application/json",
        filename: "text-contrast-palette.json",
      };

    case "dynamic":
      return {
        content: artifactText(value),
        mime: "text/css",

        filename:
          value.artifact.format === "css-color-class"
            ? "text-contrast-palette-rule.css"
            : "text-contrast-palette-functions.css",
      };
  }
}

/**
 * Display/copy/download of an already prepared artifact.
 *
 * Does not own:
 * - export preparation or settings;
 * - naming;
 * - CSS execution or verification.
 *
 * The owner passes null as soon as the artifact becomes stale.
 * Artifacts are shared readonly and must not be mutated.
 */
export class ExportArtifactView {
  readonly element = document.createElement("div");

  private labelsValue: ExportArtifactViewLabels;

  private artifactValue: PaletteDisplayedArtifact | null = null;

  private readonly events = new AbortController();

  private readonly actionsElement = document.createElement("div");

  private readonly copyElement = button();
  private readonly downloadElement = button();
  private readonly mappingElement = button();

  private readonly feedbackElement = document.createElement("p");

  private readonly feedbackView = new StatusView(this.feedbackElement);

  private readonly codeRegion = codeRegion();

  private readonly exampleElement = document.createElement("details");

  private readonly exampleSummaryElement = document.createElement("summary");

  private readonly exampleRegion = codeRegion();

  private readonly mappingView: ExportMappingView;

  private feedback: Feedback = null;

  private feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  private copySequence = 0;
  private copying = false;

  private readonly downloadURLs = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();

  private disposed = false;

  constructor(labels: ExportArtifactViewLabels) {
    this.labelsValue = structuredClone(labels);

    this.mappingView = new ExportMappingView(this.labelsValue.mapping);

    this.element.classList.add("tcl-palette-export__artifact");

    this.actionsElement.classList.add("tcl-palette-export__actions");

    this.actionsElement.append(
      this.copyElement,
      this.downloadElement,
      this.mappingElement,
    );

    this.feedbackElement.classList.add("tcl-palette-export__feedback");

    this.feedbackElement.setAttribute("role", "status");
    this.feedbackElement.setAttribute("aria-atomic", "true");

    this.exampleElement.classList.add("tcl-palette-export__example");

    this.exampleElement.append(
      this.exampleSummaryElement,
      this.exampleRegion.pre,
    );

    this.element.append(
      this.actionsElement,
      this.feedbackElement,
      this.codeRegion.pre,
      this.mappingView.element,
      this.exampleElement,
    );

    const { signal } = this.events;

    this.copyElement.addEventListener(
      "click",
      () => {
        void this.copy();
      },
      { signal },
    );

    this.downloadElement.addEventListener("click", () => this.download(false), {
      signal,
    });

    this.mappingElement.addEventListener("click", () => this.download(true), {
      signal,
    });

    this.render();
  }

  set labels(value: ExportArtifactViewLabels) {
    this.assertActive();

    this.labelsValue = structuredClone(value);

    this.mappingView.labels = this.labelsValue.mapping;

    this.render();
  }

  setArtifact(value: PaletteDisplayedArtifact | null): void {
    this.assertActive();

    if (value === this.artifactValue) return;

    this.copySequence += 1;
    this.copying = false;

    this.clearFeedback();

    this.artifactValue = value;

    this.codeRegion.code.textContent =
      value === null ? "" : artifactText(value);

    this.exampleRegion.code.textContent =
      value === null ? "" : (exampleText(value) ?? "");

    /*
     * Only fixed CSS values have a row-to-property mapping.
     * Dynamic rules do not pretend to export the palette entries.
     */
    this.mappingView.setArtifact(value?.kind === "css" ? value.artifact : null);

    this.render();
  }

  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;
    this.copySequence += 1;

    this.events.abort();
    this.clearFeedback();

    for (const [url, timer] of this.downloadURLs) {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
    }

    this.downloadURLs.clear();

    this.mappingView.dispose();
    this.feedbackView.dispose();

    this.artifactValue = null;

    this.element.remove();
  }

  private async copy(): Promise<void> {
    const artifact = this.artifactValue;

    if (!artifact || this.copying || this.disposed) {
      return;
    }

    const sequence = ++this.copySequence;
    const content = artifactText(artifact);

    this.copying = true;
    this.clearFeedback();
    this.render();

    const isCurrent = (): boolean =>
      !this.disposed &&
      this.element.isConnected &&
      this.copySequence === sequence &&
      this.artifactValue === artifact;

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard API unavailable");
      }

      await navigator.clipboard.writeText(content);

      if (!isCurrent()) return;

      this.feedback = "copied";
      this.renderFeedback();

      this.feedbackTimer = setTimeout(() => {
        this.feedbackTimer = null;

        if (this.disposed) return;

        this.feedback = null;
        this.renderFeedback();
      }, 4000);
    } catch {
      if (!isCurrent()) return;

      /*
       * Manual fallback intentionally focuses the code region.
       * Successful copying never moves focus.
       */
      this.codeRegion.pre.focus();

      const selection = window.getSelection();

      if (selection) {
        const range = document.createRange();
        range.selectNodeContents(this.codeRegion.code);

        selection.removeAllRanges();
        selection.addRange(range);
      }

      this.feedback = "manualCopy";
      this.renderFeedback();
    } finally {
      if (!this.disposed && this.copySequence === sequence) {
        this.copying = false;
        this.render();
      }
    }
  }

  private download(mapping: boolean): void {
    const artifact = this.artifactValue;

    if (!artifact || this.disposed) return;

    const output = downloadContent(artifact, mapping);

    if (!output) return;

    this.clearFeedback();

    let url: string | null = null;
    let anchor: HTMLAnchorElement | null = null;

    try {
      const blob = new Blob([output.content], {
        type: `${output.mime};charset=utf-8`,
      });

      url = URL.createObjectURL(blob);

      anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = output.filename;

      document.body.append(anchor);
      anchor.click();

      const downloadURL = url;

      const timer = setTimeout(() => {
        URL.revokeObjectURL(downloadURL);
        this.downloadURLs.delete(downloadURL);
      }, 1000);

      this.downloadURLs.set(downloadURL, timer);
    } catch {
      if (url !== null) {
        URL.revokeObjectURL(url);
      }

      this.feedback = "downloadFailed";
    } finally {
      anchor?.remove();
      this.renderFeedback();
    }

    /*
     * Starting a browser download does not confirm that
     * the browser or operating system saved the file.
     */
  }

  private render(): void {
    const artifact = this.artifactValue;
    const labels = this.labelsValue;

    this.element.hidden = artifact === null;

    this.copyElement.textContent = labels.copy;
    this.copyElement.disabled = artifact === null || this.copying;

    this.copyElement.setAttribute("aria-busy", String(this.copying));

    this.downloadElement.textContent = labels.download;
    this.downloadElement.disabled = artifact === null;

    this.mappingElement.textContent = labels.downloadMapping;

    this.mappingElement.hidden = artifact?.kind !== "css";

    this.codeRegion.pre.setAttribute("aria-label", labels.code);

    const hasExample = artifact !== null && exampleText(artifact) !== null;

    this.exampleElement.hidden = !hasExample;

    this.exampleSummaryElement.textContent = labels.example;

    this.exampleRegion.pre.setAttribute("aria-label", labels.example);

    this.renderFeedback();
  }

  private renderFeedback(): void {
    const feedback = this.feedback;

    if (feedback === null) {
      this.feedbackElement.removeAttribute("data-kind");
      this.feedbackView.set(null);
      return;
    }

    const tone =
      feedback === "copied"
        ? "success"
        : feedback === "manualCopy"
          ? "warning"
          : "error";

    this.feedbackElement.dataset.kind = tone;

    this.feedbackView.set({
      tone,
      message: this.labelsValue[feedback],
    });
  }

  private clearFeedback(): void {
    if (this.feedbackTimer !== null) {
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = null;
    }

    this.feedback = null;

    if (!this.disposed) {
      this.renderFeedback();
    }
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Export artifact view has been disposed");
    }
  }
}
