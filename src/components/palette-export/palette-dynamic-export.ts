import { opaque, requireOpaque, toCSS } from "../../domain/colors/srgb";

import type { EvaluatedPalette } from "../../browser/palette/evaluate-palette";

import { exportReportTone } from "../../browser/verification/report-tone";

import { PaletteDynamicExportSession } from "../../app/palette/palette-dynamic-export-session";

import type { PaletteDynamicSessionState } from "../../app/palette/palette-dynamic-export-session";

import type {
  PaletteDynamicErrorCode,
  PaletteDynamicExport as PaletteDynamicArtifact,
} from "../../exporters/palette/export-dynamic-rule";

import { ColorField } from "../../ui/color-field/color-field";

import type { ColorFieldLabels } from "../../ui/color-field/color-field";

import { StatusView } from "../../ui/status/status-view";

import type { StatusPresentation } from "../../ui/status/status";

import { DynamicRowPicker } from "./dynamic-row-picker";

import type { DynamicRowPickerLabels } from "./dynamic-row-picker";

import { ExportArtifactView } from "./export-artifact-view";

import type {
  ExportArtifactViewLabels,
  PaletteDisplayedArtifact,
} from "./export-artifact-view";

export interface PaletteDynamicExportLabels {
  readonly scope: string;

  readonly source: string;
  readonly native: string;
  readonly current: string;
  readonly pinned: string;

  readonly format: string;
  readonly classFormat: string;
  readonly functionsFormat: string;

  readonly classScope: string;
  readonly functionsScope: string;
  readonly functionsWarning: string;

  readonly fallbackHint: string;
  readonly invalidFallback: string;

  readonly prepare: string;
  readonly verify: string;

  readonly generationFailed: string;

  readonly inputErrors: Record<PaletteDynamicErrorCode, string>;

  readonly notVerified: string;
  readonly verificationRunning: string;
  readonly verificationFailed: string;
  readonly verificationUnavailable: string;

  /**
   * {total}, {matches}, {differs}, {unavailable}
   */
  readonly verificationCompleted: string;

  readonly verificationScope: string;

  readonly picker: DynamicRowPickerLabels;
  readonly fallback: ColorFieldLabels;
  readonly artifact: ExportArtifactViewLabels;
}

function button(): HTMLButtonElement {
  const element = document.createElement("button");

  element.type = "button";
  element.classList.add("button");

  return element;
}

function option(value: string): HTMLOptionElement {
  const element = document.createElement("option");
  element.value = value;
  return element;
}

function field(caption: HTMLElement, control: HTMLElement): HTMLLabelElement {
  const element = document.createElement("label");

  element.classList.add("field");
  element.append(caption, control);

  return element;
}

function format(
  template: string,
  values: Readonly<Record<string, number>>,
): string {
  let result = template;

  for (const [key, value] of Object.entries(values)) {
    result = result.replaceAll(`{${key}}`, String(value));
  }

  return result;
}

/**
 * Dynamic-rule export UI.
 *
 * Uses applied palette conditions only.
 * Fixed-value export settings belong to a separate session.
 *
 * Does not implement a second CSS compiler or verification runtime.
 */
export class PaletteDynamicExport {
  readonly element = document.createElement("div");

  private labelsValue: PaletteDynamicExportLabels;

  private readonly session: PaletteDynamicExportSession;
  private readonly unsubscribe: () => void;

  private readonly events = new AbortController();

  private evaluation: EvaluatedPalette | null = null;
  private environmentVerificationAllowed = true;

  private fallbackValid = true;

  private displayedGeneration: PaletteDynamicArtifact | null = null;
  private displayedArtifact: PaletteDisplayedArtifact | null = null;

  private readonly scopeElement = document.createElement("p");

  private readonly fieldsElement = document.createElement("div");

  private readonly sourceCaptionElement = document.createElement("span");

  private readonly sourceElement = document.createElement("select");

  private readonly sourceOptions = {
    native: option("native"),
    current: option("current"),
    pinned: option("pinned"),
  };

  private readonly formatCaptionElement = document.createElement("span");

  private readonly formatElement = document.createElement("select");

  private readonly classOptionElement = option("css-color-class");

  private readonly functionsOptionElement = option("css-color-functions");

  private readonly formatScopeElement = document.createElement("p");

  private readonly functionsWarningElement = document.createElement("p");

  private readonly fallbackElement = document.createElement("div");

  private readonly fallbackHintElement = document.createElement("p");

  private readonly fallbackField: ColorField;

  private readonly actionsElement = document.createElement("div");

  private readonly prepareElement = button();
  private readonly verifyElement = button();

  private readonly generationStatusElement = document.createElement("p");

  private readonly generationStatusView = new StatusView(
    this.generationStatusElement,
  );

  private readonly verificationElement = document.createElement("p");

  private readonly verificationView = new StatusView(this.verificationElement);

  private readonly verificationScopeElement = document.createElement("p");

  private readonly picker: DynamicRowPicker;
  private readonly artifactView: ExportArtifactView;

  private disposed = false;

  constructor(labels: PaletteDynamicExportLabels) {
    this.labelsValue = structuredClone(labels);

    /*
     * Explicit initial fallback.
     * It is not calculated as a "safe" foreground.
     */
    const fallback = opaque([1, 1, 1]);

    this.session = new PaletteDynamicExportSession(fallback);

    this.picker = new DynamicRowPicker(this.labelsValue.picker, (colorId) => {
      this.session.setSettings({ colorId });
    });

    this.artifactView = new ExportArtifactView(this.labelsValue.artifact);

    this.fallbackField = new ColorField({
      allowAlpha: false,

      onChange: (input) => {
        this.session.setSettings({
          fallback: requireOpaque(input.color),
        });
      },
    });

    this.fallbackField.setValue({
      notation: toCSS(fallback),
      color: fallback,
    });

    this.fallbackField.setLabels(this.labelsValue.fallback);

    this.initialize();
    this.bindEvents();

    this.unsubscribe = this.session.subscribe((state) => {
      this.render(state);
    });

    this.render(this.session.getSnapshot());
  }

  set labels(value: PaletteDynamicExportLabels) {
    this.assertActive();

    this.labelsValue = structuredClone(value);

    this.picker.labels = this.labelsValue.picker;
    this.fallbackField.setLabels(this.labelsValue.fallback);

    this.artifactView.labels = this.labelsValue.artifact;

    this.render(this.session.getSnapshot());
  }

  setEvaluation(value: EvaluatedPalette | null): void {
    this.assertActive();

    if (value === this.evaluation) return;

    /*
     * Update the view's source before session notifications,
     * which synchronously call render().
     */
    this.evaluation = value;
    this.session.setEvaluation(value);

    this.updateVerificationAvailability();
    this.render(this.session.getSnapshot());
  }

  /**
   * Environmental restriction only.
   * Local fallback validity is combined with it internally.
   */
  setVerificationAllowed(value: boolean): void {
    this.assertActive();

    this.environmentVerificationAllowed = value;
    this.updateVerificationAvailability();
    this.render(this.session.getSnapshot());
  }

  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;

    this.events.abort();
    this.unsubscribe();
    this.session.dispose();

    this.picker.dispose();
    this.fallbackField.dispose();
    this.artifactView.dispose();

    this.generationStatusView.dispose();
    this.verificationView.dispose();

    this.evaluation = null;
    this.displayedGeneration = null;
    this.displayedArtifact = null;

    this.element.remove();
  }

  private initialize(): void {
    this.element.classList.add("tcl-palette-dynamic-export");

    this.fieldsElement.classList.add("fields");

    this.sourceElement.append(
      this.sourceOptions.native,
      this.sourceOptions.current,
      this.sourceOptions.pinned,
    );

    this.formatElement.append(
      this.classOptionElement,
      this.functionsOptionElement,
    );

    this.fieldsElement.append(
      field(this.sourceCaptionElement, this.sourceElement),
      field(this.formatCaptionElement, this.formatElement),
    );

    for (const element of [
      this.scopeElement,
      this.formatScopeElement,
      this.fallbackHintElement,
      this.verificationScopeElement,
    ]) {
      element.classList.add("hint");
    }

    this.functionsWarningElement.classList.add(
      "tcl-palette-dynamic-export__warning",
    );

    this.fallbackElement.classList.add("tcl-palette-dynamic-export__fallback");

    this.fallbackElement.append(
      this.fallbackField.element,
      this.fallbackHintElement,
    );

    this.actionsElement.classList.add("tcl-palette-export__actions");

    this.actionsElement.append(this.prepareElement, this.verifyElement);

    this.generationStatusElement.classList.add(
      "tcl-palette-dynamic-export__status",
    );

    this.verificationElement.classList.add(
      "tcl-palette-dynamic-export__status",
    );

    this.generationStatusElement.setAttribute("role", "status");

    this.generationStatusElement.setAttribute("aria-atomic", "true");

    this.verificationElement.setAttribute("role", "status");

    this.verificationElement.setAttribute("aria-atomic", "true");

    this.element.append(
      this.scopeElement,
      this.fieldsElement,
      this.formatScopeElement,
      this.functionsWarningElement,
      this.picker.element,
      this.fallbackElement,
      this.actionsElement,
      this.generationStatusElement,
      this.verificationElement,
      this.verificationScopeElement,
      this.artifactView.element,
    );
  }

  private bindEvents(): void {
    const { signal } = this.events;

    this.sourceElement.addEventListener(
      "change",
      () => {
        const source = this.sourceElement.value;

        if (
          source !== "native" &&
          source !== "current" &&
          source !== "pinned"
        ) {
          return;
        }

        this.session.setSettings({ source });
      },
      { signal },
    );

    this.formatElement.addEventListener(
      "change",
      () => {
        const selected = this.formatElement.value;

        if (
          selected !== "css-color-class" &&
          selected !== "css-color-functions"
        ) {
          return;
        }

        this.session.setSettings({
          format: selected,
        });

        this.updateVerificationAvailability();
        this.render(this.session.getSnapshot());
      },
      { signal },
    );

    this.fallbackElement.addEventListener(
      "color-field-draft-change",
      () => {
        this.fallbackValid = this.fallbackField.valid;

        this.updateVerificationAvailability();
        this.render(this.session.getSnapshot());
      },
      { signal },
    );

    this.prepareElement.addEventListener(
      "click",
      () => {
        if (!this.activeDraftValid()) return;

        this.session.prepare();
      },
      { signal },
    );

    this.verifyElement.addEventListener(
      "click",
      () => {
        if (!this.activeDraftValid()) return;

        void this.session.verify();
      },
      { signal },
    );
  }

  private activeDraftValid(): boolean {
    return (
      this.session.getSnapshot().settings.format === "css-color-functions" ||
      this.fallbackValid
    );
  }

  private updateVerificationAvailability(): void {
    this.session.setVerificationAllowed(
      this.environmentVerificationAllowed && this.activeDraftValid(),
    );
  }

  private generationPresentation(
    state: PaletteDynamicSessionState,
  ): StatusPresentation | null {
    const labels = this.labelsValue;

    if (state.settings.format === "css-color-class" && !this.fallbackValid) {
      return {
        tone: "warning",
        message: labels.invalidFallback,
      };
    }

    const generation = state.generation;

    if (generation.status !== "error") return null;

    return {
      tone: "error",

      message:
        generation.kind === "input"
          ? labels.inputErrors[generation.code]
          : labels.generationFailed,
    };
  }

  private verificationPresentation(
    state: PaletteDynamicSessionState,
  ): StatusPresentation | null {
    const labels = this.labelsValue;

    if (!this.activeDraftValid()) return null;

    if (!this.environmentVerificationAllowed) {
      return {
        tone: "warning",
        message: labels.verificationUnavailable,
      };
    }

    if (state.generation.status !== "ready") {
      return null;
    }

    const verification = state.verification;

    switch (verification.status) {
      case "not-verified":
        return {
          tone: "neutral",
          message: labels.notVerified,
        };

      case "running":
        return {
          tone: "loading",
          message: labels.verificationRunning,
        };

      case "error":
        return {
          tone: "error",
          message: labels.verificationFailed,
        };

      case "completed": {
        const report = verification.report;

        if (report.status === "forced-colors") {
          return {
            tone: "warning",
            message: labels.verificationUnavailable,
          };
        }

        const matches = report.checks.filter(
          (check) => check.status === "matches",
        ).length;

        const differs = report.checks.filter(
          (check) => check.status === "differs",
        ).length;

        return {
          tone: exportReportTone(report),

          message: format(labels.verificationCompleted, {
            total: report.checks.length,
            matches,
            differs,

            unavailable: report.checks.length - matches - differs,
          }),
        };
      }
    }
  }

  private render(state: PaletteDynamicSessionState): void {
    if (this.disposed) return;

    const labels = this.labelsValue;

    this.scopeElement.textContent = labels.scope;

    this.sourceCaptionElement.textContent = labels.source;

    for (const id of ["native", "current", "pinned"] as const) {
      const available = state.availableSources.includes(id);

      this.sourceOptions[id].textContent = labels[id];
      this.sourceOptions[id].hidden = !available;
      this.sourceOptions[id].disabled = !available;
    }

    this.sourceElement.value = state.settings.source;

    this.formatCaptionElement.textContent = labels.format;

    this.classOptionElement.textContent = labels.classFormat;

    this.functionsOptionElement.textContent = labels.functionsFormat;

    this.formatElement.value = state.settings.format;

    const functions = state.settings.format === "css-color-functions";

    this.formatScopeElement.textContent = functions
      ? labels.functionsScope
      : labels.classScope;

    this.functionsWarningElement.textContent = labels.functionsWarning;

    this.functionsWarningElement.hidden = !functions;

    this.fallbackElement.hidden = functions;

    this.fallbackHintElement.textContent = labels.fallbackHint;

    this.prepareElement.textContent = labels.prepare;
    this.verifyElement.textContent = labels.verify;

    const draftValid = functions || this.fallbackValid;
    const running = state.verification.status === "running";

    this.prepareElement.disabled = !state.hasEvaluation || !draftValid;

    this.verifyElement.disabled =
      state.generation.status !== "ready" ||
      !state.verificationAllowed ||
      !draftValid ||
      running;

    this.verifyElement.setAttribute("aria-busy", String(running));

    this.picker.setValue(
      this.evaluation?.snapshot.colors ?? [],
      state.settings.colorId,
    );

    this.generationStatusView.set(this.generationPresentation(state));

    this.verificationView.set(this.verificationPresentation(state));

    this.verificationScopeElement.textContent = labels.verificationScope;

    this.verificationScopeElement.hidden = state.generation.status !== "ready";

    const generated =
      state.generation.status === "ready" && draftValid
        ? state.generation.value
        : null;

    /*
     * Keep the same wrapper during verification/status updates.
     * Otherwise the artifact viewer would treat each render as
     * a new artifact and clear copy feedback.
     */
    if (generated !== this.displayedGeneration) {
      this.displayedGeneration = generated;

      this.displayedArtifact =
        generated === null
          ? null
          : {
              kind: "dynamic",
              artifact: generated,
            };
    }

    this.artifactView.setArtifact(this.displayedArtifact);
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Palette dynamic export has been disposed");
    }
  }
}
