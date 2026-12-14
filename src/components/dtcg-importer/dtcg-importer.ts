import {
  DEFAULT_DTCG_LIMITS,
  importDtcgColors,
} from "../../formats/dtcg/dtcg-import";

import type {
  Diagnostic,
  DiagnosticCode,
  ImportReport,
} from "../../formats/dtcg/dtcg-import";

import {
  createDtcgImportRequest,
  dtcgImportAvailability,
} from "../../formats/dtcg/import-policy";

import type {
  DtcgImportAction,
  DtcgImportRequest,
} from "../../formats/dtcg/import-policy";

import { StatusView } from "../../ui/status/status-view";

import type { StatusPresentation } from "../../ui/status/status";

export type DtcgImportOwnerError =
  | "tooManyColors"
  | "invalidImport"
  | "importFailed";

export interface DtcgImporterLabels {
  /** Accessible name of the hidden native file input. */
  file: string;

  choose: string;
  selectedFile: string;
  noSelection: string;

  read: string;
  hint: string;

  colors: string;
  errors: string;
  unsupported: string;

  previous: string;
  next: string;

  /** {start}, {end}, {total} */
  range: string;

  /** {count} */
  skipped: string;

  partialConfirmation: string;
  replaceConfirmation: string;

  add: string;
  replace: string;

  selected: string;
  reading: string;
  reviewReady: string;
  reviewPartial: string;
  noColors: string;
  aborted: string;
  readError: string;
  fileTooLarge: string;
  cancelled: string;

  applying: string;
  added: string;
  replaced: string;
  noHandler: string;

  ownerErrors: Record<DtcgImportOwnerError, string>;

  diagnostics: Record<DiagnosticCode, string>;
}

export interface DtcgImporterRequestDetail extends DtcgImportRequest {
  /**
   * Identity within this component's lifetime.
   * Pass it back to finishRequest().
   */
  readonly requestId: number;
}

export type DtcgImporterOutcome =
  | { readonly kind: "success" }
  | {
      readonly kind: "error";
      readonly code: DtcgImportOwnerError;
    };

type Phase =
  | "idle"
  | "selected"
  | "reading"
  | "reviewed"
  | "read-error"
  | "file-too-large"
  | "cancelled"
  | "pending"
  | "success"
  | "action-error"
  | "no-handler";

interface PendingRequest {
  readonly id: number;
  readonly action: DtcgImportAction;
}

interface ReportList {
  readonly rootElement: HTMLDetailsElement;
  readonly summaryElement: HTMLElement;
  readonly listElement: HTMLOListElement;
  readonly navigationElement: HTMLDivElement;
  readonly previousElement: HTMLButtonElement;
  readonly rangeElement: HTMLSpanElement;
  readonly nextElement: HTMLButtonElement;

  page: number;
}

const PAGE_SIZE = 15;

/**
 * Early file-size guard, separate from the parser's UTF-16 limit.
 * The parser independently checks the decoded text.
 */
const MAX_FILE_BYTES = DEFAULT_DTCG_LIMITS.maxInputCodeUnits * 4;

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

function button(): HTMLButtonElement {
  const element = document.createElement("button");

  element.type = "button";
  element.classList.add("button");

  return element;
}

function reportList(): ReportList {
  const rootElement = document.createElement("details");

  const summaryElement = document.createElement("summary");

  const listElement = document.createElement("ol");

  const navigationElement = document.createElement("div");
  navigationElement.classList.add("tcl-dtcg-importer__navigation");

  const previousElement = button();

  const rangeElement = document.createElement("span");

  const nextElement = button();

  navigationElement.append(previousElement, rangeElement, nextElement);

  rootElement.append(summaryElement, listElement, navigationElement);

  return {
    rootElement,
    summaryElement,
    listElement,
    navigationElement,
    previousElement,
    rangeElement,
    nextElement,
    page: 0,
  };
}

export class DtcgImporter extends HTMLElement {
  private initialized = false;
  private disposed = false;

  private listeners: AbortController | null = null;
  private labelsValue: DtcgImporterLabels | null = null;

  private fileValue: File | null = null;
  private reportValue: ImportReport | null = null;

  private phase: Phase = "idle";
  private revision = 0;

  private nextRequestId = 0;
  private pendingRequest: PendingRequest | null = null;

  private completedAction: DtcgImportAction | null = null;
  private actionError: DtcgImportOwnerError | null = null;

  private successTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly fileInputElement = document.createElement("input");

  private readonly chooseButtonElement = button();
  private readonly readButtonElement = button();

  private readonly fileActionsElement = document.createElement("div");

  private readonly selectedElement = document.createElement("p");

  private readonly selectedPrefixElement = document.createElement("span");

  private readonly selectedNameElement = document.createElement("span");

  private readonly hintElement = document.createElement("p");

  private readonly statusElement = document.createElement("p");
  private readonly statusView = new StatusView(this.statusElement);

  private readonly reportElement = document.createElement("div");

  private readonly skippedElement = document.createElement("p");

  private readonly colorsList = reportList();
  private readonly errorsList = reportList();
  private readonly unsupportedList = reportList();

  private readonly partialLabelElement = document.createElement("label");

  private readonly partialInputElement = document.createElement("input");

  private readonly partialTextElement = document.createElement("span");

  private readonly replaceLabelElement = document.createElement("label");

  private readonly replaceInputElement = document.createElement("input");

  private readonly replaceTextElement = document.createElement("span");

  private readonly actionsElement = document.createElement("div");

  private readonly addButtonElement = button();
  private readonly replaceButtonElement = button();

  set labels(value: DtcgImporterLabels) {
    this.assertActive();

    this.labelsValue = structuredClone(value);

    if (this.initialized) {
      this.render();
    }
  }

  connectedCallback(): void {
    this.assertActive();

    this.initialize();
    this.bindEvents();
    this.render();
  }

  disconnectedCallback(): void {
    this.listeners?.abort();
    this.listeners = null;

    this.revision += 1;

    this.clearSuccessTimer();

    if (this.phase === "reading" || this.phase === "pending") {
      this.pendingRequest = null;
      this.phase = "cancelled";
    } else if (this.phase === "success") {
      this.phase = "reviewed";
    }
  }

  /**
   * Called by the owner after handling dtcg-import-request.
   *
   * Returns false for a stale, cancelled or completed request.
   * Success means the editor draft was changed, not evaluated.
   *
   * Errors are stored as codes so a language change can
   * translate the current message without repeating the action.
   */
  finishRequest(requestId: number, outcome: DtcgImporterOutcome): boolean {
    this.assertActive();

    const pending = this.pendingRequest;

    if (!pending || pending.id !== requestId) {
      return false;
    }

    this.pendingRequest = null;

    if (outcome.kind === "error") {
      this.actionError = outcome.code;
      this.phase = "action-error";
    } else {
      this.actionError = null;
      this.completedAction = pending.action;
      this.phase = "success";

      this.replaceInputElement.checked = false;

      this.clearSuccessTimer();

      this.successTimer = setTimeout(() => {
        this.successTimer = null;

        if (!this.disposed && this.phase === "success") {
          this.phase = "reviewed";

          this.renderStatus();
          this.updateControls();
        }
      }, 4000);
    }

    this.renderStatus();
    this.updateControls();

    return true;
  }

  dispose(): void {
    if (this.disposed) return;

    this.listeners?.abort();
    this.listeners = null;

    this.revision += 1;
    this.pendingRequest = null;

    this.clearSuccessTimer();

    this.fileValue = null;
    this.reportValue = null;
    this.fileInputElement.value = "";

    this.statusView.dispose();

    this.remove();

    this.disposed = true;
  }

  private initialize(): void {
    if (this.initialized) return;

    this.classList.add("tcl-dtcg-importer");

    this.fileInputElement.type = "file";
    this.fileInputElement.multiple = false;
    this.fileInputElement.hidden = true;

    /*
     * No extension filter: a valid token document may use
     * .tokens, .tokens.json, .json or another filename.
     */
    this.fileActionsElement.classList.add("tcl-dtcg-importer__file-actions");

    this.fileActionsElement.append(
      this.chooseButtonElement,
      this.readButtonElement,
    );

    this.selectedElement.classList.add("hint", "tcl-dtcg-importer__selected");

    this.selectedNameElement.classList.add("tcl-dtcg-importer__selected-name");

    this.selectedNameElement.dir = "auto";
    this.selectedNameElement.setAttribute("translate", "no");

    this.selectedElement.append(
      this.selectedPrefixElement,
      this.selectedNameElement,
    );

    this.hintElement.classList.add("hint");

    this.statusElement.setAttribute("role", "status");
    this.statusElement.setAttribute("aria-atomic", "true");

    this.reportElement.classList.add("tcl-dtcg-importer__report");

    this.skippedElement.classList.add("hint");

    this.colorsList.rootElement.open = true;

    this.reportElement.append(
      this.skippedElement,
      this.colorsList.rootElement,
      this.errorsList.rootElement,
      this.unsupportedList.rootElement,
    );

    this.partialInputElement.type = "checkbox";
    this.replaceInputElement.type = "checkbox";

    this.partialLabelElement.classList.add(
      "check",
      "tcl-dtcg-importer__confirmation",
    );

    this.replaceLabelElement.classList.add(
      "check",
      "tcl-dtcg-importer__confirmation",
    );

    this.partialLabelElement.append(
      this.partialInputElement,
      this.partialTextElement,
    );

    this.replaceLabelElement.append(
      this.replaceInputElement,
      this.replaceTextElement,
    );

    this.actionsElement.classList.add("tcl-dtcg-importer__actions");

    this.actionsElement.append(
      this.addButtonElement,
      this.replaceButtonElement,
    );

    this.append(
      this.fileActionsElement,
      this.selectedElement,
      this.hintElement,
      this.statusElement,
      this.reportElement,
      this.partialLabelElement,
      this.replaceLabelElement,
      this.actionsElement,
      this.fileInputElement,
    );

    this.initialized = true;
  }

  private bindEvents(): void {
    this.listeners?.abort();
    this.listeners = new AbortController();

    const { signal } = this.listeners;

    this.chooseButtonElement.addEventListener(
      "click",
      () => {
        if (this.pendingRequest || !this.labelsValue) return;

        /*
         * Allow selecting the same file again.
         * Clearing the native input does not clear fileValue.
         */
        this.fileInputElement.value = "";
        this.fileInputElement.click();
      },
      { signal },
    );

    this.fileInputElement.addEventListener(
      "change",
      () => {
        const file = this.fileInputElement.files?.[0];

        this.fileInputElement.value = "";

        /*
         * Cancelling the picker preserves the previous
         * selection, report and confirmations.
         */
        if (!file || this.pendingRequest) return;

        this.selectFile(file);
      },
      { signal },
    );

    this.readButtonElement.addEventListener(
      "click",
      () => {
        void this.readFile();
      },
      { signal },
    );

    this.partialInputElement.addEventListener(
      "change",
      () => this.updateControls(),
      { signal },
    );

    this.replaceInputElement.addEventListener(
      "change",
      () => this.updateControls(),
      { signal },
    );

    this.addButtonElement.addEventListener(
      "click",
      () => this.requestImport("add"),
      { signal },
    );

    this.replaceButtonElement.addEventListener(
      "click",
      () => this.requestImport("replace"),
      { signal },
    );

    this.bindPagination(this.colorsList);
    this.bindPagination(this.errorsList);
    this.bindPagination(this.unsupportedList);
  }

  private bindPagination(view: ReportList): void {
    const signal = this.listeners!.signal;

    view.previousElement.addEventListener(
      "click",
      () => {
        view.page = Math.max(0, view.page - 1);
        this.renderReport();
      },
      { signal },
    );

    view.nextElement.addEventListener(
      "click",
      () => {
        view.page += 1;
        this.renderReport();
      },
      { signal },
    );
  }

  private selectFile(file: File): void {
    this.revision += 1;
    this.clearSuccessTimer();

    this.fileValue = file;
    this.reportValue = null;
    this.pendingRequest = null;
    this.completedAction = null;
    this.actionError = null;

    this.partialInputElement.checked = false;
    this.replaceInputElement.checked = false;

    this.resetPages();

    this.phase = "selected";

    this.render();
  }

  private async readFile(): Promise<void> {
    const file = this.fileValue;

    if (
      !file ||
      !this.labelsValue ||
      this.pendingRequest ||
      this.phase === "reading"
    ) {
      return;
    }

    const revision = ++this.revision;

    this.clearSuccessTimer();

    this.reportValue = null;
    this.actionError = null;
    this.completedAction = null;

    this.partialInputElement.checked = false;
    this.replaceInputElement.checked = false;

    this.resetPages();

    if (file.size > MAX_FILE_BYTES) {
      this.phase = "file-too-large";
      this.render();
      return;
    }

    this.phase = "reading";
    this.render();

    try {
      const text = await file.text();

      if (!this.isCurrentRead(revision)) return;

      const report = importDtcgColors(text);

      if (!this.isCurrentRead(revision)) return;

      this.reportValue = report;
      this.phase = "reviewed";

      this.render();
    } catch {
      if (!this.isCurrentRead(revision)) return;

      this.reportValue = null;
      this.phase = "read-error";

      this.render();
    }
  }

  private isCurrentRead(revision: number): boolean {
    return !this.disposed && this.isConnected && revision === this.revision;
  }

  private requestImport(action: DtcgImportAction): void {
    if (this.pendingRequest || !this.labelsValue) return;

    if (action === "replace" && !this.replaceInputElement.checked) {
      return;
    }

    const request = createDtcgImportRequest(
      this.reportValue,
      action,
      this.partialInputElement.checked,
    );

    if (!request) return;

    this.clearSuccessTimer();

    const requestId = ++this.nextRequestId;

    this.pendingRequest = {
      id: requestId,
      action,
    };

    this.actionError = null;
    this.phase = "pending";

    this.renderStatus();
    this.updateControls();

    const detail: DtcgImporterRequestDetail = {
      ...request,
      requestId,
    };

    const event = new CustomEvent<DtcgImporterRequestDetail>(
      "dtcg-import-request",
      {
        bubbles: true,
        cancelable: true,
        detail,
      },
    );

    this.dispatchEvent(event);

    /*
     * The owner accepts responsibility with preventDefault().
     * It may finish synchronously during dispatch.
     */
    if (this.pendingRequest?.id === requestId && !event.defaultPrevented) {
      this.pendingRequest = null;
      this.phase = "no-handler";

      this.renderStatus();
      this.updateControls();
    }
  }

  private resetPages(): void {
    this.colorsList.page = 0;
    this.errorsList.page = 0;
    this.unsupportedList.page = 0;
  }

  private render(): void {
    const labels = this.labelsValue;

    if (labels) {
      this.fileInputElement.setAttribute("aria-label", labels.file);

      this.chooseButtonElement.textContent = labels.choose;
      this.readButtonElement.textContent = labels.read;
      this.hintElement.textContent = labels.hint;

      this.partialTextElement.textContent = labels.partialConfirmation;

      this.replaceTextElement.textContent = labels.replaceConfirmation;

      this.addButtonElement.textContent = labels.add;
      this.replaceButtonElement.textContent = labels.replace;

      this.selectedPrefixElement.textContent = this.fileValue
        ? `${labels.selectedFile}: `
        : labels.noSelection;

      this.selectedNameElement.textContent = this.fileValue?.name ?? "";
    }

    this.renderReport();
    this.renderStatus();
    this.updateControls();
  }

  private renderReport(): void {
    const labels = this.labelsValue;
    const report = this.reportValue;

    this.reportElement.hidden = !labels || !report;

    if (!labels || !report) {
      this.clearReportLists();
      return;
    }

    const showSkipped = !report.aborted && report.skippedNonColorTokens > 0;

    this.skippedElement.hidden = !showSkipped;

    this.skippedElement.textContent = showSkipped
      ? format(labels.skipped, {
          count: report.skippedNonColorTokens,
        })
      : "";
    this.renderList(
      this.colorsList,
      labels.colors,
      report.colors.length,
      (index) => {
        const color = report.colors[index];

        const item = document.createElement("li");

        const pathElement = this.pathElement(color.path);

        const colorElement = document.createElement("code");
        colorElement.dir = "auto";
        colorElement.setAttribute("translate", "no");
        colorElement.textContent = color.input.notation;

        item.append(pathElement, document.createTextNode(" — "), colorElement);

        return item;
      },
    );

    this.renderList(
      this.errorsList,
      labels.errors,
      report.errors.length,
      (index) => this.diagnosticElement(report.errors[index]),
    );

    this.renderList(
      this.unsupportedList,
      labels.unsupported,
      report.unsupported.length,
      (index) => this.diagnosticElement(report.unsupported[index]),
    );
  }

  private clearReportLists(): void {
    for (const view of [
      this.colorsList,
      this.errorsList,
      this.unsupportedList,
    ]) {
      view.listElement.replaceChildren();
      view.rootElement.hidden = true;
    }

    this.skippedElement.textContent = "";
  }

  private renderList(
    view: ReportList,
    title: string,
    total: number,
    createItem: (index: number) => HTMLLIElement,
  ): void {
    const labels = this.labelsValue!;

    view.rootElement.hidden = total === 0;
    view.summaryElement.textContent = `${title}: ${total}`;

    const lastPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1);

    view.page = Math.min(Math.max(0, view.page), lastPage);

    const start = view.page * PAGE_SIZE;
    const end = Math.min(total, start + PAGE_SIZE);

    const fragment = document.createDocumentFragment();

    for (let index = start; index < end; index += 1) {
      fragment.append(createItem(index));
    }

    view.listElement.start = start + 1;
    view.listElement.replaceChildren(fragment);

    view.previousElement.textContent = labels.previous;
    view.nextElement.textContent = labels.next;

    view.previousElement.disabled = view.page === 0;
    view.nextElement.disabled = view.page === lastPage;

    view.rangeElement.textContent = format(labels.range, {
      start: total === 0 ? 0 : start + 1,
      end,
      total,
    });

    view.navigationElement.hidden = total <= PAGE_SIZE;
  }

  private pathElement(path: readonly string[]): HTMLElement {
    const element = document.createElement("code");

    element.dir = "auto";
    element.setAttribute("translate", "no");

    /*
     * Preserve segment boundaries and distinguish [] from [""].
     */
    element.textContent = JSON.stringify(path);

    return element;
  }

  private diagnosticElement(diagnostic: Diagnostic): HTMLLIElement {
    const item = document.createElement("li");

    const messageElement = document.createElement("span");
    messageElement.textContent = this.labelsValue!.diagnostics[diagnostic.code];

    const codeElement = document.createElement("code");
    codeElement.setAttribute("translate", "no");
    codeElement.textContent = diagnostic.code;

    item.append(
      messageElement,
      document.createTextNode(" "),
      this.pathElement(diagnostic.path),
      document.createTextNode(" · "),
      codeElement,
    );

    return item;
  }

  private renderStatus(): void {
    const labels = this.labelsValue;

    if (!labels) {
      this.statusView.set(null);
      return;
    }

    let status: StatusPresentation | null = null;

    switch (this.phase) {
      case "idle":
        break;

      case "selected":
        status = {
          tone: "neutral",
          message: labels.selected,
        };
        break;

      case "reading":
        status = {
          tone: "loading",
          message: labels.reading,
        };
        break;

      case "reviewed": {
        const report = this.reportValue;

        if (!report) break;

        if (report.aborted) {
          status = {
            tone: "error",
            message: labels.aborted,
          };
        } else if (report.colors.length === 0) {
          status = {
            tone: "warning",
            message: labels.noColors,
          };
        } else {
          const partial =
            report.errors.length > 0 || report.unsupported.length > 0;

          status = {
            tone: partial ? "warning" : "neutral",
            message: partial ? labels.reviewPartial : labels.reviewReady,
          };
        }

        break;
      }

      case "read-error":
        status = {
          tone: "error",
          message: labels.readError,
        };
        break;

      case "file-too-large":
        status = {
          tone: "error",
          message: labels.fileTooLarge,
        };
        break;

      case "cancelled":
        status = {
          tone: "neutral",
          message: labels.cancelled,
        };
        break;

      case "pending":
        status = {
          tone: "loading",
          message: labels.applying,
        };
        break;

      case "success":
        status = {
          tone: "success",
          message:
            this.completedAction === "replace" ? labels.replaced : labels.added,
        };
        break;

      case "action-error":
        status = {
          tone: "error",
          message: labels.ownerErrors[this.actionError ?? "importFailed"],
        };
        break;

      case "no-handler":
        status = {
          tone: "error",
          message: labels.noHandler,
        };
        break;
    }

    this.statusView.set(status);
  }

  private updateControls(): void {
    const labelled = this.labelsValue !== null;
    const pending = this.pendingRequest !== null;
    const reading = this.phase === "reading";

    this.fileInputElement.disabled = pending || !labelled;
    this.chooseButtonElement.disabled = pending || !labelled;

    this.readButtonElement.disabled =
      !labelled || !this.fileValue || reading || pending;

    const availability = dtcgImportAvailability(
      this.reportValue,
      this.partialInputElement.checked,
    );

    const actionableReport =
      this.reportValue !== null &&
      !this.reportValue.aborted &&
      this.reportValue.colors.length > 0;

    this.partialLabelElement.hidden =
      !labelled || !actionableReport || !availability.partial;

    this.replaceLabelElement.hidden = !labelled || !actionableReport;

    this.partialInputElement.disabled = pending;
    this.replaceInputElement.disabled = pending;

    const allowed = labelled && availability.allowed && !pending && !reading;

    this.addButtonElement.disabled = !allowed;

    this.replaceButtonElement.disabled =
      !allowed || !this.replaceInputElement.checked;

    this.actionsElement.hidden = !labelled || !actionableReport;

    /*
     * The status live-region is outside this busy subtree.
     */
    this.reportElement.setAttribute("aria-busy", String(reading));
  }

  private clearSuccessTimer(): void {
    if (this.successTimer !== null) {
      clearTimeout(this.successTimer);
      this.successTimer = null;
    }
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("DTCG importer has been disposed");
    }
  }
}
