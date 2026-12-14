import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import { copyConfiguration } from "../../domain/experiment/configuration";

import type { OpaqueSRGB } from "../../domain/colors/srgb";

import { requireOpaque } from "../../domain/colors/srgb";

import { exportColorClass } from "../../exporters/css/export-color-class";

import type {
  ColorClassExport,
  ExportSource,
} from "../../exporters/css/export-color-class";

import { exportColorFunctions } from "../../exporters/css/export-color-functions";

import type { ColorFunctionsExport } from "../../exporters/css/export-color-functions";

import { StatusView } from "../../ui/status/status-view";

import type { StatusTone } from "../../ui/status/status";

export type ExportArtifact = ColorClassExport | ColorFunctionsExport;

type ExportFormat = ExportArtifact["format"];

export interface ExportVerificationRequest {
  /**
   * Identity of the exact code being checked.
   * Not a cryptographic hash or a persisted project identifier.
   */
  readonly artifactKey: string;

  readonly artifact: ExportArtifact;
  readonly configuration: ExperimentConfiguration;
}

export interface ExportVerification {
  readonly artifactKey: string;

  readonly status: "running" | "completed" | "error";

  /**
   * Localized presentation supplied by the application.
   * The application retains structured verification data.
   */
  readonly tone: StatusTone;
  readonly message: string;
}

export interface CodeExportLabels {
  summary: string;

  source: string;
  native: string;
  current: string;
  pinned: string;

  format: string;
  classFormat: string;
  functionFormat: string;

  scopeNote: string;
  backdropNote: string;
  fallbackNote: string;
  functionWarning: string;

  copy: string;
  verify: string;
  code: string;

  copied: string;
  manualCopy: string;

  invalidDraft: string;
  generationError: string;

  notVerified: string;
  verificationStale: string;
}

export interface CodeExportValue {
  readonly configuration: ExperimentConfiguration;

  /**
   * Explicit fallback for the class export.
   * Not an automatically selected "safe" color.
   */
  readonly fallback: OpaqueSRGB;

  readonly draftsValid: boolean;

  /**
   * For example, false while forced-colors is active.
   */
  readonly verificationAllowed: boolean;

  readonly labels: CodeExportLabels;
}

type Feedback = "copied" | "manual-copy" | null;

let nextExportId = 0;

function createOption(value: string): HTMLOptionElement {
  const optionElement = document.createElement("option");
  optionElement.value = value;
  return optionElement;
}

function artifactCode(artifact: ExportArtifact): string {
  return artifact.format === "css-color-functions"
    ? `${artifact.css}\n/* Usage example */\n${artifact.exampleCSS}\n`
    : artifact.css;
}

export class CodeExport extends HTMLElement {
  private initialized = false;
  private disposed = false;

  private listeners: AbortController | null = null;

  private currentValue: CodeExportValue | null = null;

  private selectedSource: ExportSource = "current";
  private selectedFormat: ExportFormat = "css-color-class";

  private artifactValue: ExportArtifact | null = null;
  private artifactKeyValue: string | null = null;

  private verificationValue: ExportVerification | null = null;
  private hadVerification = false;

  private copying = false;
  private copySequence = 0;

  private feedbackValue: Feedback = null;

  private feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly detailsElement = document.createElement("details");

  private readonly summaryElement = document.createElement("summary");

  private readonly sourceTextElement = document.createElement("span");

  private readonly sourceSelectElement = document.createElement("select");

  private readonly nativeOptionElement = createOption("native");

  private readonly currentOptionElement = createOption("current");

  private readonly pinnedOptionElement = createOption("pinned");

  private readonly formatTextElement = document.createElement("span");

  private readonly formatSelectElement = document.createElement("select");

  private readonly classOptionElement = createOption("css-color-class");

  private readonly functionOptionElement = createOption("css-color-functions");

  private readonly scopeElement = document.createElement("p");

  private readonly backdropElement = document.createElement("p");

  private readonly fallbackElement = document.createElement("p");

  private readonly functionWarningElement = document.createElement("p");

  private readonly errorElement = document.createElement("p");

  private readonly copyButtonElement = document.createElement("button");

  private readonly verifyButtonElement = document.createElement("button");

  private readonly feedbackElement = document.createElement("p");

  private readonly verificationElement = document.createElement("p");

  private readonly preElement = document.createElement("pre");

  private readonly codeElement = document.createElement("code");

  private readonly verificationStatusView = new StatusView(
    this.verificationElement,
  );

  private readonly feedbackStatusView = new StatusView(this.feedbackElement);

  set value(value: CodeExportValue) {
    this.assertActive();

    this.currentValue = {
      ...value,
      configuration: copyConfiguration(value.configuration),
      fallback: requireOpaque(value.fallback),
      labels: { ...value.labels },
    };

    if (
      this.selectedSource === "pinned" &&
      value.configuration.pinned === null
    ) {
      this.selectedSource = "current";
    }

    if (this.isConnected) {
      this.initialize();
      this.generateArtifact();
      this.updatePresentation();
    }
  }

  set verification(value: ExportVerification | null) {
    this.assertActive();

    /*
     * Ignore late results for a different code artifact.
     */
    if (value !== null && value.artifactKey !== this.artifactKeyValue) {
      return;
    }

    this.verificationValue = value ? { ...value } : null;

    if (value !== null) {
      this.hadVerification = true;
    }

    if (this.initialized) {
      this.updatePresentation();
    }
  }

  connectedCallback(): void {
    this.assertActive();

    this.initialize();
    this.bindEvents();

    if (this.currentValue) {
      this.generateArtifact();
      this.updatePresentation();
    }
  }

  disconnectedCallback(): void {
    this.listeners?.abort();
    this.listeners = null;

    this.copySequence++;
    this.copying = false;

    this.clearFeedback();
  }

  dispose(): void {
    if (this.disposed) return;

    this.listeners?.abort();

    this.copySequence++;
    this.clearFeedback();

    this.feedbackStatusView.dispose();
    this.verificationStatusView.dispose();

    this.remove();
    this.disposed = true;
  }

  private initialize(): void {
    if (this.initialized) return;

    this.classList.add("tcl-code-export");

    this.detailsElement.className = "tcl-code-export__details";

    const fieldsElement = document.createElement("div");
    fieldsElement.className = "fields";

    const sourceLabelElement = document.createElement("label");
    sourceLabelElement.className = "field";

    this.sourceSelectElement.append(
      this.nativeOptionElement,
      this.currentOptionElement,
      this.pinnedOptionElement,
    );

    sourceLabelElement.append(this.sourceTextElement, this.sourceSelectElement);

    const formatLabelElement = document.createElement("label");
    formatLabelElement.className = "field";

    this.formatSelectElement.append(
      this.classOptionElement,
      this.functionOptionElement,
    );

    formatLabelElement.append(this.formatTextElement, this.formatSelectElement);

    fieldsElement.append(sourceLabelElement, formatLabelElement);

    for (const element of [
      this.scopeElement,
      this.backdropElement,
      this.fallbackElement,
    ]) {
      element.className = "hint";
    }

    this.functionWarningElement.className = "tcl-code-export__warning";

    this.errorElement.className = "tcl-code-export__error";
    this.errorElement.setAttribute("role", "status");

    const actionsElement = document.createElement("div");
    actionsElement.className = "tcl-code-export__actions";

    for (const button of [this.copyButtonElement, this.verifyButtonElement]) {
      button.type = "button";
      button.className = "button";
    }

    actionsElement.append(this.copyButtonElement, this.verifyButtonElement);

    this.feedbackElement.className = "tcl-code-export__feedback";

    this.feedbackElement.setAttribute("role", "status");
    this.feedbackElement.setAttribute("aria-atomic", "true");

    const verificationId = `tcl-export-verification-${++nextExportId}`;

    this.verificationElement.id = verificationId;
    this.verificationElement.className = "tcl-code-export__verification";

    this.verificationElement.setAttribute("role", "status");
    this.verificationElement.setAttribute("aria-atomic", "true");

    this.verifyButtonElement.setAttribute("aria-describedby", verificationId);

    this.preElement.className = "tcl-code-export__code";
    this.preElement.tabIndex = 0;
    this.preElement.setAttribute("translate", "no");

    this.codeElement.setAttribute("translate", "no");
    this.preElement.append(this.codeElement);

    this.detailsElement.append(
      this.summaryElement,
      fieldsElement,
      this.scopeElement,
      this.backdropElement,
      this.fallbackElement,
      this.functionWarningElement,
      this.errorElement,
      actionsElement,
      this.feedbackElement,
      this.verificationElement,
      this.preElement,
    );

    this.append(this.detailsElement);
    this.initialized = true;
  }

  private bindEvents(): void {
    this.listeners?.abort();
    this.listeners = new AbortController();

    const { signal } = this.listeners;

    this.sourceSelectElement.addEventListener(
      "change",
      () => {
        this.selectedSource = this.sourceSelectElement.value as ExportSource;

        this.generateArtifact();
        this.updatePresentation();
      },
      { signal },
    );

    this.formatSelectElement.addEventListener(
      "change",
      () => {
        this.selectedFormat = this.formatSelectElement.value as ExportFormat;

        this.generateArtifact();
        this.updatePresentation();
      },
      { signal },
    );

    this.copyButtonElement.addEventListener(
      "click",
      () => {
        void this.copyCode();
      },
      { signal },
    );

    this.verifyButtonElement.addEventListener(
      "click",
      () => this.requestVerification(),
      { signal },
    );
  }

  private generateArtifact(): void {
    const value = this.currentValue;
    if (!value) return;

    let artifact: ExportArtifact | null = null;

    if (value.draftsValid) {
      try {
        artifact =
          this.selectedFormat === "css-color-class"
            ? exportColorClass(value.configuration, {
                source: this.selectedSource,
                fallback: value.fallback,
              })
            : exportColorFunctions(value.configuration, this.selectedSource);
      } catch (error) {
        console.error("CSS export generation failed:", error);
      }
    }

    const code = artifact ? artifactCode(artifact) : "";
    const nextKey = artifact
      ? JSON.stringify({
          format: artifact.format,
          source: artifact.source,
          code,
        })
      : null;

    if (nextKey !== this.artifactKeyValue) {
      this.copySequence++;
      this.copying = false;

      this.clearFeedback();

      this.artifactKeyValue = nextKey;
      this.verificationValue = null;

      this.dispatchEvent(
        new CustomEvent("export-artifact-change", {
          bubbles: true,
          detail: { artifactKey: nextKey },
        }),
      );
    }

    this.artifactValue = artifact;

    if (this.codeElement.textContent !== code) {
      this.codeElement.textContent = code;
    }
  }

  private requestVerification(): void {
    const value = this.currentValue;

    if (
      !value ||
      !value.draftsValid ||
      !value.verificationAllowed ||
      !this.artifactValue ||
      !this.artifactKeyValue ||
      this.verificationValue?.status === "running"
    ) {
      return;
    }

    const detail: ExportVerificationRequest = {
      artifactKey: this.artifactKeyValue,
      artifact: structuredClone(this.artifactValue),
      configuration: copyConfiguration(value.configuration),
    };

    this.dispatchEvent(
      new CustomEvent<ExportVerificationRequest>(
        "export-verification-request",
        {
          bubbles: true,
          detail,
        },
      ),
    );
  }

  private async copyCode(): Promise<void> {
    if (
      this.copying ||
      !this.currentValue?.draftsValid ||
      !this.artifactValue
    ) {
      return;
    }

    const code = artifactCode(this.artifactValue);
    const key = this.artifactKeyValue;
    const sequence = ++this.copySequence;

    this.copying = true;
    this.clearFeedback();
    this.updatePresentation();

    const isCurrent = (): boolean =>
      this.isConnected &&
      !this.disposed &&
      this.copySequence === sequence &&
      this.artifactKeyValue === key;

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard API unavailable");
      }

      await navigator.clipboard.writeText(code);

      if (!isCurrent()) return;

      this.feedbackValue = "copied";
      this.renderFeedback();

      this.feedbackTimer = setTimeout(() => {
        this.feedbackTimer = null;
        this.feedbackValue = null;
        this.renderFeedback();
      }, 4000);
    } catch {
      if (!isCurrent()) return;

      /*
       * Manual fallback intentionally focuses the code region.
       * Successful copying does not move focus.
       */
      this.preElement.focus();

      const selection = window.getSelection();

      if (selection) {
        const range = document.createRange();
        range.selectNodeContents(this.codeElement);

        selection.removeAllRanges();
        selection.addRange(range);
      }

      this.feedbackValue = "manual-copy";
      this.renderFeedback();
    } finally {
      if (sequence === this.copySequence) {
        this.copying = false;

        if (this.isConnected) {
          this.updatePresentation();
        }
      }
    }
  }

  private updatePresentation(): void {
    const value = this.currentValue;
    if (!value || !this.initialized) return;

    const { labels } = value;

    this.summaryElement.textContent = labels.summary;

    this.sourceTextElement.textContent = labels.source;

    this.nativeOptionElement.textContent = labels.native;
    this.currentOptionElement.textContent = labels.current;
    this.pinnedOptionElement.textContent = labels.pinned;

    this.pinnedOptionElement.disabled = value.configuration.pinned === null;

    this.pinnedOptionElement.hidden = value.configuration.pinned === null;

    this.sourceSelectElement.value = this.selectedSource;

    this.formatTextElement.textContent = labels.format;
    this.classOptionElement.textContent = labels.classFormat;
    this.functionOptionElement.textContent = labels.functionFormat;

    this.formatSelectElement.value = this.selectedFormat;

    this.scopeElement.textContent = labels.scopeNote;
    this.backdropElement.textContent = labels.backdropNote;
    this.fallbackElement.textContent = labels.fallbackNote;

    this.fallbackElement.hidden = this.selectedFormat !== "css-color-class";

    this.functionWarningElement.textContent = labels.functionWarning;

    this.functionWarningElement.hidden =
      this.selectedFormat !== "css-color-functions";

    this.errorElement.textContent = !value.draftsValid
      ? labels.invalidDraft
      : this.artifactValue === null
        ? labels.generationError
        : "";

    this.errorElement.hidden = this.errorElement.textContent === "";

    const available = value.draftsValid && this.artifactValue !== null;

    this.copyButtonElement.textContent = labels.copy;
    this.copyButtonElement.disabled = !available || this.copying;

    this.copyButtonElement.setAttribute("aria-busy", String(this.copying));

    this.verifyButtonElement.textContent = labels.verify;
    this.verifyButtonElement.disabled =
      !available ||
      !value.verificationAllowed ||
      this.verificationValue?.status === "running";

    this.preElement.hidden = !available;
    this.preElement.setAttribute("aria-label", labels.code);

    this.verificationStatusView.set(
      this.verificationValue
        ? {
            tone: this.verificationValue.tone,
            message: this.verificationValue.message,
          }
        : {
            tone: this.hadVerification ? "warning" : "neutral",

            message: this.hadVerification
              ? labels.verificationStale
              : labels.notVerified,
          },
    );

    this.renderFeedback();
  }

  private renderFeedback(): void {
    const labels = this.currentValue?.labels;

    if (!labels || this.feedbackValue === null) {
      this.feedbackElement.removeAttribute("data-kind");
      this.feedbackStatusView.set(null);
      return;
    }

    const copied = this.feedbackValue === "copied";

    /*
     * data-kind preserves the existing compact background.
     * StatusView supplies the shared text tone and marker.
     */
    this.feedbackElement.dataset.kind = copied ? "success" : "warning";

    this.feedbackStatusView.set({
      tone: copied ? "success" : "warning",
      message: copied ? labels.copied : labels.manualCopy,
    });
  }

  private clearFeedback(): void {
    if (this.feedbackTimer !== null) {
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = null;
    }

    this.feedbackValue = null;
    this.renderFeedback();
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Code export has been disposed");
    }
  }
}
