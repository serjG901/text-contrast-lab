import type { EvaluatedPalette } from "../../browser/palette/evaluate-palette";

import { PaletteExportSession } from "../../app/palette/palette-export-session";

import type { PaletteExportSessionState } from "../../app/palette/palette-export-session";

import type { PaletteValuesErrorCode } from "../../exporters/palette/palette-values";

import type { ExportNameDiagnosticCode } from "../../exporters/palette/export-names";

import { ExportKeyEditor } from "./export-key-editor";

import type {
  ExportKeyEditorLabels,
  ExportKeyEntry,
} from "./export-key-editor";

import { ExportArtifactView } from "./export-artifact-view";

import type { ExportArtifactViewLabels } from "./export-artifact-view";

import { PaletteDynamicExport } from "./palette-dynamic-export";

import type { PaletteDynamicExportLabels } from "./palette-dynamic-export";

import { StatusView } from "../../ui/status/status-view";

import type { StatusPresentation } from "../../ui/status/status";

export interface PaletteExportLabels {
  readonly summary: string;

  readonly purpose: string;
  readonly fixedPurpose: string;
  readonly dynamicPurpose: string;
  readonly scope: string;
  readonly fixedValues: string;
  readonly privacy: string;
  readonly keysResetNotice: string;

  readonly source: string;
  readonly native: string;
  readonly current: string;
  readonly pinned: string;

  readonly content: string;
  readonly textOnly: string;
  readonly backgroundsAndText: string;

  readonly format: string;
  readonly css: string;
  readonly json: string;

  readonly includeReferences: string;

  readonly prepare: string;
  readonly preparePartial: string;

  readonly preparing: string;
  readonly namingFailed: string;
  readonly unexpectedError: string;

  /** {count} */
  readonly partialRequired: string;

  readonly noCompleteRows: string;

  readonly excludedSummary: string;
  readonly diagnosticsSummary: string;

  readonly previous: string;
  readonly next: string;

  /** {from}, {to}, {total} */
  readonly range: string;

  readonly namingErrors: Record<ExportNameDiagnosticCode, string>;

  readonly preparationErrors: Record<PaletteValuesErrorCode, string>;

  readonly keys: ExportKeyEditorLabels;
  readonly artifact: ExportArtifactViewLabels;
}

interface DetailItem {
  readonly message: string;
  readonly colorIds: readonly string[];
}

const DETAIL_PAGE_SIZE = 15;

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
 * Fixed-value export UI for a complete applied palette.
 *
 * Owns DOM and presentation.
 * PaletteExportSession owns settings, key drafts and artifacts.
 *
 * Does not evaluate colors or use the filtered results viewport
 * as an export source.
 */
export class PaletteExport {
  readonly element = document.createElement("details");

  private labelsValue: PaletteExportLabels;

  private purposeValue: "fixed" | "dynamic" = "fixed";

  private readonly purposeCaptionElement = document.createElement("span");

  private readonly purposeSelectElement = document.createElement("select");

  private readonly fixedPurposeOptionElement = option("fixed");

  private readonly dynamicPurposeOptionElement = option("dynamic");

  private readonly fixedPanelElement = document.createElement("div");

  private readonly dynamicPanel: PaletteDynamicExport;

  private readonly session = new PaletteExportSession();
  private readonly unsubscribe: () => void;

  private evaluation: EvaluatedPalette | null = null;

  private entries: readonly ExportKeyEntry[] = [];

  private readonly namesById = new Map<
    string,
    { readonly name: string; readonly ordinal: number }
  >();

  private entriesIncludeReferences: boolean | null = null;

  private readonly events = new AbortController();

  private readonly summaryElement = document.createElement("summary");

  private readonly scopeElement = document.createElement("p");
  private readonly fixedElement = document.createElement("p");
  private readonly privacyElement = document.createElement("p");
  private readonly resetNoticeElement = document.createElement("p");

  private readonly fieldsElement = document.createElement("div");

  private readonly sourceCaptionElement = document.createElement("span");

  private readonly sourceElement = document.createElement("select");

  private readonly sourceOptions = {
    native: option("native"),
    current: option("current"),
    pinned: option("pinned"),
  };

  private readonly contentCaptionElement = document.createElement("span");

  private readonly contentElement = document.createElement("select");

  private readonly textOptionElement = option("text");

  private readonly backgroundsOptionElement = option("background-and-text");

  private readonly formatCaptionElement = document.createElement("span");

  private readonly formatElement = document.createElement("select");

  private readonly cssOptionElement = option("css");
  private readonly jsonOptionElement = option("json");

  private readonly referencesLabelElement = document.createElement("label");

  private readonly referencesInputElement = document.createElement("input");

  private readonly referencesTextElement = document.createElement("span");

  private readonly prepareElement = button();
  private readonly partialElement = button();

  private readonly actionsElement = document.createElement("div");

  private readonly statusElement = document.createElement("p");
  private readonly statusView = new StatusView(this.statusElement);

  private readonly detailElement = document.createElement("details");

  private readonly detailSummaryElement = document.createElement("summary");

  private readonly detailListElement = document.createElement("ul");

  private readonly detailNavigationElement = document.createElement("div");

  private readonly detailPreviousElement = button();
  private readonly detailRangeElement = document.createElement("span");
  private readonly detailNextElement = button();

  private detailPage = 1;
  private detailItems: readonly DetailItem[] = [];

  private observedOperation: PaletteExportSessionState["operation"] | null =
    null;

  private readonly keyEditor: ExportKeyEditor;
  private readonly artifactView: ExportArtifactView;

  private disposed = false;

  constructor(
    labels: PaletteExportLabels,
    dynamicLabels: PaletteDynamicExportLabels,
  ) {
    this.labelsValue = structuredClone(labels);

    this.dynamicPanel = new PaletteDynamicExport(dynamicLabels);

    this.keyEditor = new ExportKeyEditor((colorId, value) => {
      this.session.setExportKey(colorId, value);
    });

    this.artifactView = new ExportArtifactView(this.labelsValue.artifact);

    this.initialize();
    this.bindEvents();

    this.unsubscribe = this.session.subscribe((state) => {
      this.render(state);
    });

    this.render(this.session.getSnapshot());
  }

  set labels(value: PaletteExportLabels) {
    this.assertActive();

    this.labelsValue = structuredClone(value);
    this.artifactView.labels = this.labelsValue.artifact;

    /*
     * Translation does not change the export session or
     * trigger hashing/preparation.
     */
    this.render(this.session.getSnapshot());
  }

  set dynamicLabels(value: PaletteDynamicExportLabels) {
    this.assertActive();

    this.dynamicPanel.labels = value;
  }

  setVerificationAllowed(value: boolean): void {
    this.assertActive();

    this.dynamicPanel.setVerificationAllowed(value);
  }

  /**
   * Accept only the complete applied result.
   * Repeated delivery of the same object preserves drafts/artifact.
   */
  setEvaluation(value: EvaluatedPalette | null): void {
    this.assertActive();

    if (value === this.evaluation) return;

    this.evaluation = value;
    this.entriesIncludeReferences = null;

    this.namesById.clear();

    value?.snapshot.colors.forEach((color, index) => {
      this.namesById.set(color.id, {
        name: color.name,
        ordinal: index + 1,
      });
    });

    this.dynamicPanel.setEvaluation(value);
    this.session.setEvaluation(value);
  }

  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;

    this.events.abort();
    this.unsubscribe();
    this.session.dispose();

    this.dynamicPanel.dispose();

    this.keyEditor.dispose();
    this.artifactView.dispose();
    this.statusView.dispose();

    this.namesById.clear();
    this.entries = [];
    this.detailItems = [];
    this.evaluation = null;

    this.element.remove();
  }

  private initialize(): void {
    this.element.classList.add("tcl-palette-export");

    this.fieldsElement.classList.add("fields");

    this.sourceElement.append(
      this.sourceOptions.native,
      this.sourceOptions.current,
      this.sourceOptions.pinned,
    );

    this.contentElement.append(
      this.textOptionElement,
      this.backgroundsOptionElement,
    );

    this.formatElement.append(this.cssOptionElement, this.jsonOptionElement);

    this.fieldsElement.append(
      field(this.sourceCaptionElement, this.sourceElement),
      field(this.contentCaptionElement, this.contentElement),
      field(this.formatCaptionElement, this.formatElement),
    );

    this.referencesLabelElement.classList.add("check");
    this.referencesInputElement.type = "checkbox";

    this.referencesLabelElement.append(
      this.referencesInputElement,
      this.referencesTextElement,
    );

    for (const element of [
      this.scopeElement,
      this.fixedElement,
      this.privacyElement,
      this.resetNoticeElement,
    ]) {
      element.classList.add("hint");
    }

    this.actionsElement.classList.add("tcl-palette-export__actions");

    this.actionsElement.append(this.prepareElement);

    this.statusElement.classList.add("tcl-palette-export__status");

    this.statusElement.setAttribute("role", "status");
    this.statusElement.setAttribute("aria-atomic", "true");

    this.detailElement.classList.add("tcl-palette-export__diagnostics");

    this.detailNavigationElement.classList.add(
      "tcl-palette-export__navigation",
    );

    this.detailNavigationElement.append(
      this.detailPreviousElement,
      this.detailRangeElement,
      this.detailNextElement,
    );

    this.detailElement.append(
      this.detailSummaryElement,
      this.detailListElement,
      this.detailNavigationElement,
    );

    /*
     * The explicit partial action follows the review list.
     * It does not silently authorize later changed settings.
     */
    this.purposeSelectElement.append(
      this.fixedPurposeOptionElement,
      this.dynamicPurposeOptionElement,
    );

    const purposeField = field(
      this.purposeCaptionElement,
      this.purposeSelectElement,
    );

    purposeField.classList.add("tcl-palette-export__purpose");

    this.fixedPanelElement.classList.add("tcl-palette-export__fixed");

    this.fixedPanelElement.append(
      this.fixedElement,
      this.fieldsElement,
      this.referencesLabelElement,
      this.privacyElement,
      this.resetNoticeElement,
      this.keyEditor.element,
      this.actionsElement,
      this.statusElement,
      this.detailElement,
      this.partialElement,
      this.artifactView.element,
    );

    this.element.append(
      this.summaryElement,
      this.scopeElement,
      purposeField,
      this.fixedPanelElement,
      this.dynamicPanel.element,
    );
  }

  private bindEvents(): void {
    const { signal } = this.events;

    this.purposeSelectElement.addEventListener(
      "change",
      () => {
        const value = this.purposeSelectElement.value;

        if (value !== "fixed" && value !== "dynamic") {
          return;
        }

        this.purposeValue = value;

        /*
         * Visibility only. Do not recreate panels or reset
         * their sessions, key drafts, fallback or artifacts.
         */
        this.render(this.session.getSnapshot());
      },
      { signal },
    );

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

    this.contentElement.addEventListener(
      "change",
      () => {
        const content = this.contentElement.value;

        if (content !== "text" && content !== "background-and-text") {
          return;
        }

        this.session.setSettings({ content });
      },
      { signal },
    );

    this.formatElement.addEventListener(
      "change",
      () => {
        const format = this.formatElement.value;

        if (format !== "css" && format !== "json") return;

        this.session.setSettings({ format });
      },
      { signal },
    );

    this.referencesInputElement.addEventListener(
      "change",
      () => {
        this.session.setSettings({
          includeReferences: this.referencesInputElement.checked,
        });
      },
      { signal },
    );

    this.prepareElement.addEventListener(
      "click",
      () => {
        void this.session.prepare();
      },
      { signal },
    );

    this.partialElement.addEventListener(
      "click",
      () => {
        const operation = this.session.getSnapshot().operation;

        if (
          operation.status !== "blocked" ||
          operation.reason !== "partial-confirmation-required"
        ) {
          return;
        }

        this.session.confirmPartial(true);
        void this.session.prepare();
      },
      { signal },
    );

    this.detailPreviousElement.addEventListener(
      "click",
      () => {
        this.detailPage -= 1;
        this.renderDetailPage();
      },
      { signal },
    );

    this.detailNextElement.addEventListener(
      "click",
      () => {
        this.detailPage += 1;
        this.renderDetailPage();
      },
      { signal },
    );
  }

  private updateEntries(includeReferences: boolean): void {
    if (this.entriesIncludeReferences === includeReferences) {
      return;
    }

    this.entriesIncludeReferences = includeReferences;

    this.entries = (this.evaluation?.snapshot.colors ?? [])
      .map(
        (color, index): ExportKeyEntry => ({
          colorId: color.id,
          ordinal: index + 1,
          name: color.name,

          ...(color.path === undefined ? {} : { path: color.path }),
        }),
      )
      .filter((entry) => {
        if (includeReferences) return true;

        return (
          this.evaluation!.snapshot.colors[entry.ordinal - 1].role !==
          "reference"
        );
      });
  }

  private render(state: PaletteExportSessionState): void {
    if (this.disposed) return;

    const labels = this.labelsValue;
    const operation = state.operation;
    const preparing = operation.status === "preparing";

    this.element.hidden = !state.hasEvaluation;

    this.summaryElement.textContent = labels.summary;
    this.scopeElement.textContent = labels.scope;

    this.purposeCaptionElement.textContent = labels.purpose;

    this.fixedPurposeOptionElement.textContent = labels.fixedPurpose;

    this.dynamicPurposeOptionElement.textContent = labels.dynamicPurpose;

    this.purposeSelectElement.value = this.purposeValue;

    this.fixedPanelElement.hidden = this.purposeValue !== "fixed";

    this.dynamicPanel.element.hidden =
      this.purposeValue !== "dynamic" || !state.hasEvaluation;
    this.fixedElement.textContent = labels.fixedValues;
    this.privacyElement.textContent = labels.privacy;
    this.resetNoticeElement.textContent = labels.keysResetNotice;

    this.sourceCaptionElement.textContent = labels.source;
    this.contentCaptionElement.textContent = labels.content;
    this.formatCaptionElement.textContent = labels.format;

    for (const id of ["native", "current", "pinned"] as const) {
      const available = state.availableSources.includes(id);

      this.sourceOptions[id].textContent = labels[id];
      this.sourceOptions[id].hidden = !available;
      this.sourceOptions[id].disabled = !available;
    }

    this.sourceElement.value = state.settings.source;

    this.textOptionElement.textContent = labels.textOnly;
    this.backgroundsOptionElement.textContent = labels.backgroundsAndText;

    this.contentElement.value = state.settings.content;

    this.cssOptionElement.textContent = labels.css;
    this.jsonOptionElement.textContent = labels.json;

    this.formatElement.value = state.settings.format;

    this.referencesTextElement.textContent = labels.includeReferences;

    this.referencesInputElement.checked = state.settings.includeReferences;

    this.prepareElement.textContent = labels.prepare;
    this.prepareElement.disabled = !state.hasEvaluation || preparing;

    this.prepareElement.setAttribute("aria-busy", String(preparing));

    this.partialElement.textContent = labels.preparePartial;

    this.partialElement.hidden =
      operation.status !== "blocked" ||
      operation.reason !== "partial-confirmation-required";

    this.updateEntries(state.settings.includeReferences);

    const invalidIds = new Set<string>();
    const duplicateIds = new Set<string>();

    if (operation.status === "error" && operation.kind === "naming") {
      for (const error of operation.errors) {
        if (error.code === "invalid-export-key") {
          for (const colorId of error.colorIds) {
            invalidIds.add(colorId);
          }
        }

        if (error.code === "duplicate-export-key") {
          for (const colorId of error.colorIds) {
            duplicateIds.add(colorId);
          }
        }
      }
    }

    this.keyEditor.setValue({
      entries: this.entries,

      keys: new Map(
        state.exportKeys.map(({ colorId, value }) => [colorId, value]),
      ),

      invalidIds,
      duplicateIds,

      labels: labels.keys,
    });

    /*
     * Updating settings immediately removes an old artifact.
     * Translation keeps the same ready artifact object.
     */
    this.artifactView.setArtifact(
      operation.status === "ready" ? operation.artifact : null,
    );

    this.statusView.set(this.operationPresentation(state));

    const changedOperation = this.observedOperation !== operation;

    if (changedOperation) {
      this.observedOperation = operation;
      this.detailPage = 1;
    }

    this.detailItems = this.operationDetails(state);

    this.detailElement.hidden = this.detailItems.length === 0;

    this.detailSummaryElement.textContent =
      operation.status === "blocked"
        ? labels.excludedSummary
        : labels.diagnosticsSummary;

    /*
     * Expose the reviewed list immediately when preparation
     * encounters a new block or error.
     * Language changes do not force it open again.
     */
    if (changedOperation && this.detailItems.length > 0) {
      this.detailElement.open = true;
    }

    this.renderDetailPage();
  }

  private operationPresentation(
    state: PaletteExportSessionState,
  ): StatusPresentation | null {
    const operation = state.operation;
    const labels = this.labelsValue;

    switch (operation.status) {
      case "idle":
      case "ready":
        return null;

      case "preparing":
        return {
          tone: "loading",
          message: labels.preparing,
        };

      case "blocked":
        return {
          tone: "warning",

          message:
            operation.reason === "no-complete-rows"
              ? labels.noCompleteRows
              : format(labels.partialRequired, {
                  count: operation.excluded.length,
                }),
        };

      case "error":
        return {
          tone: "error",

          message:
            operation.kind === "naming"
              ? labels.namingFailed
              : operation.kind === "preparation"
                ? labels.preparationErrors[operation.code]
                : labels.unexpectedError,
        };
    }
  }

  private operationDetails(
    state: PaletteExportSessionState,
  ): readonly DetailItem[] {
    const operation = state.operation;

    if (operation.status === "blocked") {
      return operation.excluded.map((entry) => ({
        /*
         * Identifiers name the unavailable states.
         * No user-provided string is interpreted as markup.
         */
        message: entry.unavailableStates.join(", "),
        colorIds: [entry.colorId],
      }));
    }

    if (operation.status === "error" && operation.kind === "naming") {
      return operation.errors.flatMap((error): DetailItem[] => {
        const message = this.labelsValue.namingErrors[error.code];

        if (error.colorIds.length === 0) {
          return [
            {
              message,
              colorIds: [],
            },
          ];
        }

        /*
         * One displayed detail per affected row.
         * Pagination must bound identities as well as messages.
         */
        return error.colorIds.map((colorId) => ({
          message,
          colorIds: [colorId],
        }));
      });
    }

    return [];
  }

  private renderDetailPage(): void {
    const labels = this.labelsValue;

    const total = this.detailItems.length;

    const pages = Math.max(1, Math.ceil(total / DETAIL_PAGE_SIZE));

    this.detailPage = Math.max(1, Math.min(this.detailPage, pages));

    const start = (this.detailPage - 1) * DETAIL_PAGE_SIZE;

    const end = Math.min(total, start + DETAIL_PAGE_SIZE);

    const fragment = document.createDocumentFragment();

    for (const detail of this.detailItems.slice(start, end)) {
      const item = document.createElement("li");

      const messageElement = document.createElement("span");

      messageElement.textContent = detail.message;
      item.append(messageElement);

      if (detail.colorIds.length > 0) {
        const identities = document.createElement("ul");

        for (const colorId of detail.colorIds) {
          const identity = document.createElement("li");
          const source = this.namesById.get(colorId);

          const ordinalElement = document.createElement("span");

          ordinalElement.textContent =
            source === undefined ? "" : `${source.ordinal}. `;

          const nameElement = document.createElement("span");

          nameElement.dir = "auto";
          nameElement.setAttribute("translate", "no");
          nameElement.textContent = source?.name || colorId;

          const idElement = document.createElement("code");

          idElement.setAttribute("translate", "no");
          idElement.textContent = colorId;

          identity.append(
            ordinalElement,
            nameElement,
            document.createTextNode(" · "),
            idElement,
          );

          identities.append(identity);
        }

        item.append(identities);
      }

      fragment.append(item);
    }

    this.detailListElement.replaceChildren(fragment);

    this.detailPreviousElement.textContent = labels.previous;
    this.detailNextElement.textContent = labels.next;

    this.detailPreviousElement.disabled = this.detailPage <= 1;

    this.detailNextElement.disabled = this.detailPage >= pages;

    this.detailRangeElement.textContent = format(labels.range, {
      from: total === 0 ? 0 : start + 1,
      to: end,
      total,
    });

    this.detailNavigationElement.hidden = total <= DETAIL_PAGE_SIZE;
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Palette export has been disposed");
    }
  }
}
