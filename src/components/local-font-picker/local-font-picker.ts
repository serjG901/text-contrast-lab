import { MAX_LOCAL_FONT_BYTES } from "../../browser/fonts/local-font";

import type { LocalFontOptions } from "../../browser/fonts/local-font";

import { StatusView } from "../../ui/status/status-view";

import type { StatusPresentation } from "../../ui/status/status";

export interface LocalFontPickerLabels {
  heading: string;
  choose: string;
  selected: string;
  noSelection: string;

  variable: string;
  weight: string;
  minimumWeight: string;
  maximumWeight: string;

  metadataHint: string;
  privacyHint: string;

  load: string;
  cancel: string;

  invalidWeight: string;
  tooLarge: string;
  unsupportedFile: string;
}

export interface LocalFontPickerValue {
  readonly loading: boolean;
  readonly resourceStatus: StatusPresentation | null;
  readonly labels: LocalFontPickerLabels;
}

export interface LocalFontLoadRequest {
  readonly file: File;
  readonly options: LocalFontOptions;
}

let nextPickerId = 0;

function numericField(value: number): {
  root: HTMLLabelElement;
  text: HTMLSpanElement;
  input: HTMLInputElement;
} {
  const root = document.createElement("label");
  root.className = "field";

  const text = document.createElement("span");
  const input = document.createElement("input");

  input.type = "number";
  input.min = "100";
  input.max = "900";
  input.step = "100";
  input.value = String(value);

  root.append(text, input);

  return { root, text, input };
}

function readWeight(input: HTMLInputElement): number | null {
  if (input.value.trim() === "" || input.validity.badInput) {
    return null;
  }

  const value = input.valueAsNumber;

  /*
   * Spinner step does not restrict manually entered precision.
   */
  return Number.isFinite(value) && value >= 100 && value <= 900 ? value : null;
}

export class LocalFontPicker extends HTMLElement {
  private initialized = false;
  private disposed = false;

  private listeners: AbortController | null = null;
  private currentValue: LocalFontPickerValue | null = null;

  private selectedFile: File | null = null;

  private errorCode: "invalidWeight" | "tooLarge" | "unsupportedFile" | null =
    null;

  private readonly headingElement = document.createElement("h4");

  private readonly fileInputElement = document.createElement("input");

  private readonly chooseButtonElement = document.createElement("button");

  private readonly selectedElement = document.createElement("p");

  private readonly variableLabelElement = document.createElement("label");

  private readonly variableInputElement = document.createElement("input");

  private readonly variableTextElement = document.createElement("span");

  private readonly staticWeight = numericField(400);
  private readonly minimumWeight = numericField(100);
  private readonly maximumWeight = numericField(900);

  private readonly metadataFieldsElement = document.createElement("div");

  private readonly metadataHintElement = document.createElement("p");

  private readonly privacyHintElement = document.createElement("p");

  private readonly loadButtonElement = document.createElement("button");

  private readonly cancelButtonElement = document.createElement("button");

  private readonly resourceElement = document.createElement("p");

  private readonly errorElement = document.createElement("p");

  private readonly resourceStatusView = new StatusView(this.resourceElement);

  set value(value: LocalFontPickerValue) {
    this.assertActive();

    this.currentValue = {
      ...value,
      labels: { ...value.labels },
    };

    if (this.isConnected) {
      this.initialize();
      this.updatePresentation();
    }
  }

  connectedCallback(): void {
    this.assertActive();
    this.initialize();
    this.bindEvents();
    this.updatePresentation();
  }

  disconnectedCallback(): void {
    this.listeners?.abort();
    this.resourceStatusView.dispose();
    this.listeners = null;
  }

  /**
   * Clear the unsubmitted selection when switching projects
   * or resetting the font source.
   *
   * This does not remove a registered FontFace.
   */
  clearSelection(): void {
    this.selectedFile = null;
    this.fileInputElement.value = "";
    this.errorCode = null;

    this.clearInvalidAttributes();
    this.updatePresentation();
  }

  dispose(): void {
    if (this.disposed) return;

    this.listeners?.abort();
    this.selectedFile = null;

    this.remove();
    this.disposed = true;
  }

  private initialize(): void {
    if (this.initialized) return;

    this.classList.add("tcl-local-font-picker");

    const id = ++nextPickerId;
    const errorId = `tcl-local-font-error-${id}`;
    const metadataHintId = `tcl-local-font-metadata-${id}`;

    this.headingElement.className = "tcl-local-font-picker__heading";

    this.fileInputElement.type = "file";
    this.fileInputElement.accept = ".woff2,.woff,.ttf,.otf";
    this.fileInputElement.hidden = true;

    for (const button of [
      this.chooseButtonElement,
      this.loadButtonElement,
      this.cancelButtonElement,
    ]) {
      button.type = "button";
      button.className = "button";
    }

    this.selectedElement.className = "hint";

    /*
     * A filename is user/resource data, not interface text.
     * The line includes a translated prefix but should not
     * have its filename rewritten by a page translator.
     */
    this.selectedElement.setAttribute("translate", "no");

    this.variableLabelElement.className = "check";
    this.variableInputElement.type = "checkbox";

    this.variableLabelElement.append(
      this.variableInputElement,
      this.variableTextElement,
    );

    this.metadataFieldsElement.className = "fields";

    this.metadataFieldsElement.append(
      this.staticWeight.root,
      this.minimumWeight.root,
      this.maximumWeight.root,
    );

    for (const field of [
      this.staticWeight,
      this.minimumWeight,
      this.maximumWeight,
    ]) {
      field.input.setAttribute(
        "aria-describedby",
        `${metadataHintId} ${errorId}`,
      );
    }

    this.metadataHintElement.id = metadataHintId;
    this.metadataHintElement.className = "hint";

    this.privacyHintElement.className = "hint";

    const actionsElement = document.createElement("div");
    actionsElement.className = "tcl-local-font-picker__actions";

    actionsElement.append(
      this.chooseButtonElement,
      this.loadButtonElement,
      this.cancelButtonElement,
    );

    this.resourceElement.className = "tcl-local-font-picker__resource";

    this.resourceElement.setAttribute("role", "status");
    this.resourceElement.setAttribute("aria-atomic", "true");

    this.errorElement.id = errorId;
    this.errorElement.className = "tcl-local-font-picker__error";
    this.errorElement.setAttribute("role", "status");
    this.errorElement.hidden = true;

    this.append(
      this.headingElement,
      this.selectedElement,
      this.variableLabelElement,
      this.metadataFieldsElement,
      this.metadataHintElement,
      this.privacyHintElement,
      actionsElement,
      this.resourceElement,
      this.errorElement,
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
         * Cancelling the picker preserves an earlier selection.
         */
        if (!file) return;

        this.errorCode = null;

        if (file.size === 0 || file.size > MAX_LOCAL_FONT_BYTES) {
          this.errorCode = "tooLarge";
          this.updatePresentation();
          return;
        }

        if (!/\.(?:woff2?|ttf|otf)$/iu.test(file.name)) {
          this.errorCode = "unsupportedFile";
          this.updatePresentation();
          return;
        }

        this.selectedFile = file;
        this.updatePresentation();
      },
      { signal },
    );

    this.variableInputElement.addEventListener(
      "change",
      () => {
        this.errorCode = null;
        this.clearInvalidAttributes();
        this.updatePresentation();
      },
      { signal },
    );

    for (const field of [
      this.staticWeight,
      this.minimumWeight,
      this.maximumWeight,
    ]) {
      field.input.addEventListener(
        "input",
        () => {
          if (this.errorCode === "invalidWeight") {
            this.errorCode = null;
          }

          this.clearInvalidAttributes();
          this.updatePresentation();
        },
        { signal },
      );
    }

    this.loadButtonElement.addEventListener("click", () => this.requestLoad(), {
      signal,
    });

    this.cancelButtonElement.addEventListener(
      "click",
      () => {
        this.dispatchEvent(
          new CustomEvent("local-font-cancel", {
            bubbles: true,
          }),
        );
      },
      { signal },
    );
  }

  private requestLoad(): void {
    if (!this.selectedFile || !this.currentValue || this.currentValue.loading) {
      return;
    }

    this.clearInvalidAttributes();
    this.errorCode = null;

    let options: LocalFontOptions;

    if (this.variableInputElement.checked) {
      const minimum = readWeight(this.minimumWeight.input);
      const maximum = readWeight(this.maximumWeight.input);

      this.minimumWeight.input.setAttribute(
        "aria-invalid",
        String(minimum === null),
      );

      this.maximumWeight.input.setAttribute(
        "aria-invalid",
        String(maximum === null),
      );

      if (minimum === null || maximum === null || minimum > maximum) {
        if (minimum !== null && maximum !== null && minimum > maximum) {
          this.minimumWeight.input.setAttribute("aria-invalid", "true");

          this.maximumWeight.input.setAttribute("aria-invalid", "true");
        }

        this.errorCode = "invalidWeight";
        this.updatePresentation();
        return;
      }

      options = { weight: [minimum, maximum] };
    } else {
      const weight = readWeight(this.staticWeight.input);

      if (weight === null) {
        this.staticWeight.input.setAttribute("aria-invalid", "true");

        this.errorCode = "invalidWeight";
        this.updatePresentation();
        return;
      }

      options = { weight };
    }

    const detail: LocalFontLoadRequest = {
      file: this.selectedFile,
      options,
    };

    this.dispatchEvent(
      new CustomEvent<LocalFontLoadRequest>("local-font-load-request", {
        bubbles: true,
        detail,
      }),
    );
  }

  private clearInvalidAttributes(): void {
    for (const field of [
      this.staticWeight,
      this.minimumWeight,
      this.maximumWeight,
    ]) {
      field.input.removeAttribute("aria-invalid");
    }
  }

  private updatePresentation(): void {
    const value = this.currentValue;

    if (!value || !this.initialized) return;

    const { labels, loading } = value;
    const variable = this.variableInputElement.checked;

    this.headingElement.textContent = labels.heading;

    this.selectedElement.textContent = this.selectedFile
      ? `${labels.selected}: ${this.selectedFile.name}`
      : labels.noSelection;

    this.variableTextElement.textContent = labels.variable;

    this.staticWeight.text.textContent = labels.weight;
    this.minimumWeight.text.textContent = labels.minimumWeight;
    this.maximumWeight.text.textContent = labels.maximumWeight;

    this.staticWeight.root.hidden = variable;
    this.minimumWeight.root.hidden = !variable;
    this.maximumWeight.root.hidden = !variable;

    this.metadataHintElement.textContent = labels.metadataHint;
    this.privacyHintElement.textContent = labels.privacyHint;

    this.chooseButtonElement.textContent = labels.choose;
    this.loadButtonElement.textContent = labels.load;
    this.cancelButtonElement.textContent = labels.cancel;

    this.chooseButtonElement.disabled = loading;

    this.loadButtonElement.disabled = loading || this.selectedFile === null;

    this.cancelButtonElement.hidden = !loading;

    this.variableInputElement.disabled = loading;

    for (const field of [
      this.staticWeight,
      this.minimumWeight,
      this.maximumWeight,
    ]) {
      field.input.disabled = loading;
    }

    /*
     * Do not mark the live-region itself aria-busy:
     * users should hear loading status immediately.
     */
    this.metadataFieldsElement.setAttribute("aria-busy", String(loading));

    this.resourceStatusView.set(value.resourceStatus);

    this.errorElement.textContent = this.errorCode
      ? labels[this.errorCode]
      : "";

    this.errorElement.hidden = this.errorCode === null;
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Local font picker has been disposed");
    }
  }
}
