import { assertContent } from "../../domain/experiment/presentation";

import type { SampleContent } from "../../domain/experiment/presentation";

import {
  assertTypography,
  copyTypography,
  defaultTypography,
} from "../../domain/typography/typography";

import type {
  GenericFont,
  TextAlignment,
  Typography,
} from "../../domain/typography/typography";

import type {
  LocalFontPicker,
  LocalFontPickerLabels,
} from "../local-font-picker/local-font-picker";

import type {
  GoogleFontPicker,
  GoogleFontPickerLabels,
} from "../google-font-picker/google-font-picker";

import type { GoogleFontRequest } from "../../browser/fonts/google-font";

import type { StatusPresentation } from "../../ui/status/status";

export interface TextEditorData {
  readonly content: SampleContent;
  readonly typography: Typography;
  readonly customLabel: boolean;
  readonly customText: boolean;
}

export interface TextEditorLabels {
  summary: string;

  label: string;
  text: string;

  /**
   * Retained temporarily for compatibility with existing dictionaries.
   * Individual text-reset buttons are no longer displayed.
   */
  restoreLabel: string;
  restoreText: string;

  restoreContent: string;
  restoreTypography: string;

  font: string;
  systemUI: string;
  sansSerif: string;
  serif: string;
  monospace: string;
  namedFont: string;
  localFont: string;
  localFontPicker: LocalFontPickerLabels;
  googleFont: string;
  googleFontPicker: GoogleFontPickerLabels;
  familyName: string;
  fontHint: string;

  size: string;
  weight: string;
  weightHint: string;
  lineHeight: string;
  alignment: string;
  alignStart: string;
  alignCenter: string;
  alignEnd: string;

  invalidLabel: string;
  invalidText: string;
  invalidTypography: string;
  segmenterUnavailable: string;
  previousValuesShown: string;
}

export interface TextEditorValue {
  readonly data: TextEditorData;
  readonly labels: TextEditorLabels;
}

export interface TextChangeDetail {
  readonly data: TextEditorData;
}

export interface TextEditorFontResource {
  readonly loading: boolean;
  readonly status: StatusPresentation | null;
}

type ErrorCode =
  | "invalidLabel"
  | "invalidText"
  | "invalidTypography"
  | "segmenterUnavailable";

interface FieldView {
  readonly root: HTMLLabelElement;
  readonly labelElement: HTMLSpanElement;
}

const FONT_OPTIONS = [
  "system-ui",
  "sans-serif",
  "serif",
  "monospace",
  "named",
  "local",
  "google",
] as const;

let nextTextEditorId = 0;

function field(input: HTMLElement): FieldView {
  const root = document.createElement("label");
  root.className = "field";

  const labelElement = document.createElement("span");
  root.append(labelElement, input);

  return { root, labelElement };
}

function numericInput(
  min: number,
  max: number,
  step: number,
): HTMLInputElement {
  const input = document.createElement("input");

  input.type = "number";
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.required = true;

  return input;
}

function readNumber(input: HTMLInputElement): number | null {
  if (input.value.trim() === "" || input.validity.badInput) {
    return null;
  }

  const value = input.valueAsNumber;

  return Number.isFinite(value) &&
    value >= Number(input.min) &&
    value <= Number(input.max)
    ? value
    : null;
}

function copyData(data: TextEditorData): TextEditorData {
  assertContent(data.content);
  assertTypography(data.typography);

  if (
    typeof data.customLabel !== "boolean" ||
    typeof data.customText !== "boolean"
  ) {
    throw new Error("invalid-content-origin");
  }

  return {
    content: { ...data.content },
    typography: copyTypography(data.typography),
    customLabel: data.customLabel,
    customText: data.customText,
  };
}

function equal(first: unknown, second: unknown): boolean {
  return JSON.stringify(first) === JSON.stringify(second);
}

export class TextEditor extends HTMLElement {
  private initialized = false;
  private disposed = false;
  private listeners: AbortController | null = null;

  private acceptedData: TextEditorData | null = null;
  private labelsValue: TextEditorLabels | null = null;

  private customLabelDraft = false;
  private customTextDraft = false;

  private validValue = true;
  private lastReportedValidity: boolean | null = null;

  private errors: ErrorCode[] = [];

  private readonly segmenter =
    typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter(undefined, {
          granularity: "grapheme",
        })
      : null;

  private readonly detailsElement = document.createElement("details");

  private readonly summaryElement = document.createElement("summary");

  private readonly labelInputElement = document.createElement("input");

  private readonly textInputElement = document.createElement("textarea");

  private readonly labelField = field(this.labelInputElement);
  private readonly textField = field(this.textInputElement);

  private readonly labelCountElement = document.createElement("output");

  private readonly textCountElement = document.createElement("output");

  private readonly restoreContentButton = document.createElement("button");

  private readonly restoreTypographyButton = document.createElement("button");

  private readonly fontSelectElement = document.createElement("select");

  private readonly fontField = field(this.fontSelectElement);

  private readonly fontOptions = new Map<string, HTMLOptionElement>();

  private readonly familyInputElement = document.createElement("input");

  private readonly familyField = field(this.familyInputElement);

  private readonly fontHintElement = document.createElement("p");

  private readonly sizeInputElement = numericInput(10, 96, 1);

  private readonly weightInputElement = numericInput(100, 900, 100);

  private readonly lineHeightInputElement = numericInput(1, 2.5, 0.1);

  private readonly sizeField = field(this.sizeInputElement);
  private readonly weightField = field(this.weightInputElement);

  private readonly lineHeightField = field(this.lineHeightInputElement);
  private readonly alignmentSelectElement = document.createElement("select");

  private readonly alignmentField = field(this.alignmentSelectElement);

  private readonly alignmentOptions = new Map<
    TextAlignment,
    HTMLOptionElement
  >();

  private readonly weightHintElement = document.createElement("p");

  private readonly errorElement = document.createElement("p");

  private readonly localFontPickerElement = document.createElement(
    "tcl-local-font-picker",
  ) as LocalFontPicker;

  private fontResourceValue: TextEditorFontResource = {
    loading: false,
    status: null,
  };
  private readonly googleFontPickerElement = document.createElement(
    "tcl-google-font-picker",
  ) as GoogleFontPicker;

  private googleFontResourceValue: TextEditorFontResource = {
    loading: false,
    status: null,
  };

  set value(value: TextEditorValue) {
    this.assertActive();

    const next = copyData(value.data);
    const previous = this.acceptedData;

    this.labelsValue = { ...value.labels };
    this.acceptedData = next;

    if (!this.isConnected) return;

    this.initialize();

    /*
     * Synchronize only externally changed accepted values.
     * Unchanged values must not erase local invalid drafts.
     */
    if (
      previous === null ||
      previous.content.label !== next.content.label ||
      previous.customLabel !== next.customLabel
    ) {
      this.labelInputElement.value = next.content.label;
      this.customLabelDraft = next.customLabel;
    }

    if (
      previous === null ||
      previous.content.text !== next.content.text ||
      previous.customText !== next.customText
    ) {
      this.textInputElement.value = next.content.text;
      this.customTextDraft = next.customText;
    }

    if (previous === null || !equal(previous.typography, next.typography)) {
      this.writeTypography(next.typography);
    }

    this.updateLabels();
    this.processDraft(false);
  }

  /**
   * Local-file resource feedback.
   * Does not replace text or typography drafts.
   */
  set fontResource(value: TextEditorFontResource) {
    this.assertActive();

    this.fontResourceValue = { ...value };
    this.updateFontResources();
  }

  /**
   * Google Fonts resource feedback.
   * Installing this status never starts a network request.
   */
  set googleFontResource(value: TextEditorFontResource) {
    this.assertActive();

    this.googleFontResourceValue = { ...value };
    this.updateFontResources();
  }

  /**
   * Explicitly reset unsubmitted font requests when opening
   * or returning to another experiment.
   *
   * Does not remove registered resources; their owner does that.
   */
  clearFontSelection(): void {
    this.assertActive();

    this.localFontPickerElement.clearSelection();

    this.googleFontPickerElement.replaceDraft(this.acceptedGoogleRequest());
  }

  get valid(): boolean {
    return this.validValue;
  }

  connectedCallback(): void {
    this.assertActive();
    this.initialize();
    this.bindEvents();

    if (this.acceptedData) {
      this.writeAllAccepted();
      this.processDraft(false);
    }

    this.updateLabels();
  }

  disconnectedCallback(): void {
    this.listeners?.abort();
    this.listeners = null;
  }

  /**
   * Explicit scoped reset.
   *
   * Works even when accepted content already equals defaults
   * but the local fields contain invalid drafts.
   * Typography fields are not replaced.
   */
  resetContent(content: SampleContent): void {
    this.assertActive();
    assertContent(content);

    this.labelInputElement.value = content.label;
    this.textInputElement.value = content.text;

    this.customLabelDraft = false;
    this.customTextDraft = false;

    this.processDraft(true);
  }

  dispose(): void {
    if (this.disposed) return;

    this.listeners?.abort();

    this.localFontPickerElement.dispose();
    this.googleFontPickerElement.dispose();

    this.remove();
    this.disposed = true;
  }

  private initialize(): void {
    if (this.initialized) return;

    this.classList.add("tcl-text-editor");

    const errorId = `tcl-text-editor-error-${++nextTextEditorId}`;

    this.labelInputElement.type = "text";
    this.labelInputElement.autocomplete = "off";
    this.labelInputElement.dir = "auto";
    this.labelInputElement.setAttribute("translate", "no");

    this.textInputElement.rows = 4;
    this.textInputElement.dir = "auto";
    this.textInputElement.setAttribute("translate", "no");

    this.familyInputElement.type = "text";
    this.familyInputElement.autocomplete = "off";
    this.familyInputElement.spellcheck = false;
    this.familyInputElement.setAttribute("translate", "no");

    for (const input of this.validationInputs()) {
      input.setAttribute("aria-describedby", errorId);
    }

    for (const name of FONT_OPTIONS) {
      const option = document.createElement("option");
      option.value = name;

      this.fontOptions.set(name, option);
      this.fontSelectElement.append(option);
    }

    this.labelCountElement.className = "hint";
    this.textCountElement.className = "hint";

    for (const button of [
      this.restoreContentButton,
      this.restoreTypographyButton,
    ]) {
      button.type = "button";
      button.className = "button";
    }

    const contentActions = document.createElement("div");
    contentActions.className = "tcl-text-editor__actions";
    contentActions.append(this.restoreContentButton);

    const fontFields = document.createElement("div");
    fontFields.className = "fields";

    fontFields.append(this.fontField.root, this.familyField.root);

    for (const alignment of ["start", "center", "end"] as const) {
      const option = document.createElement("option");
      option.value = alignment;

      this.alignmentOptions.set(alignment, option);
      this.alignmentSelectElement.append(option);
    }

    this.alignmentSelectElement.setAttribute("aria-describedby", errorId);

    const numericFields = document.createElement("div");
    numericFields.className = "fields";

    numericFields.append(
      this.sizeField.root,
      this.weightField.root,
      this.lineHeightField.root,
      this.alignmentField.root,
    );

    const typographyActions = document.createElement("div");
    typographyActions.className = "tcl-text-editor__actions";
    typographyActions.append(this.restoreTypographyButton);

    this.fontHintElement.className = "hint";
    this.weightHintElement.className = "hint";

    this.errorElement.id = errorId;
    this.errorElement.className = "tcl-text-editor__error";
    this.errorElement.setAttribute("role", "status");
    this.errorElement.hidden = true;

    this.detailsElement.className = "tcl-text-editor__details";

    this.detailsElement.append(
      this.summaryElement,

      this.labelField.root,
      this.labelCountElement,

      this.textField.root,
      this.textCountElement,

      contentActions,

      fontFields,
      this.fontHintElement,

      this.localFontPickerElement,
      this.googleFontPickerElement,

      numericFields,
      this.weightHintElement,
      typographyActions,

      this.errorElement,
    );

    this.append(this.detailsElement);
    this.initialized = true;
  }

  private bindEvents(): void {
    this.listeners?.abort();
    this.listeners = new AbortController();

    const { signal } = this.listeners;

    this.alignmentSelectElement.addEventListener(
      "change",
      () => this.processDraft(true),
      { signal },
    );

    this.labelInputElement.addEventListener(
      "input",
      () => {
        this.customLabelDraft = true;
        this.processDraft(true);
      },
      { signal },
    );

    this.textInputElement.addEventListener(
      "input",
      () => {
        this.customTextDraft = true;
        this.processDraft(true);
      },
      { signal },
    );

    for (const input of [
      this.familyInputElement,
      this.sizeInputElement,
      this.weightInputElement,
      this.lineHeightInputElement,
    ]) {
      input.addEventListener("input", () => this.processDraft(true), {
        signal,
      });
    }

    this.fontSelectElement.addEventListener(
      "change",
      () => {
        this.updateFontVisibility();

        /*
         * The application can cancel pending resource loading
         * when the user explicitly chooses another source.
         *
         * This event does not itself change accepted typography.
         */
        this.dispatchEvent(
          new CustomEvent("font-source-select", {
            bubbles: true,
            detail: {
              source: this.fontSelectElement.value,
            },
          }),
        );

        this.processDraft(true);
      },
      { signal },
    );

    this.restoreContentButton.addEventListener(
      "click",
      () => {
        /*
         * The application owns localized default content.
         */
        this.dispatchEvent(
          new CustomEvent("sample-content-restore", {
            bubbles: true,
            detail: { field: "all" },
          }),
        );
      },
      { signal },
    );

    this.restoreTypographyButton.addEventListener(
      "click",
      () => {
        /*
         * The application cancels pending loads and releases
         * resources through the existing explicit reset event.
         */
        this.dispatchEvent(
          new CustomEvent("typography-reset", {
            bubbles: true,
          }),
        );

        this.localFontPickerElement.clearSelection();
        this.googleFontPickerElement.replaceDraft(null);

        this.writeTypography(defaultTypography());
        this.processDraft(true);
      },
      { signal },
    );
  }

  private writeAllAccepted(): void {
    const data = this.acceptedData;
    if (!data) return;

    this.labelInputElement.value = data.content.label;
    this.textInputElement.value = data.content.text;

    this.customLabelDraft = data.customLabel;
    this.customTextDraft = data.customText;

    this.writeTypography(data.typography);
  }

  private writeTypography(typography: Typography): void {
    const font = typography.font;

    switch (font.kind) {
      case "generic":
        this.fontSelectElement.value = font.family;
        break;

      case "named":
        this.fontSelectElement.value = "named";
        this.familyInputElement.value = font.name;
        break;

      case "local":
        this.fontSelectElement.value = "local";
        break;

      case "google":
        this.fontSelectElement.value = "google";
        break;
    }

    this.sizeInputElement.value = String(typography.size);
    this.weightInputElement.value = String(typography.weight);

    this.lineHeightInputElement.value = String(typography.lineHeight);

    this.alignmentSelectElement.value = typography.alignment;

    this.updateFontVisibility();
    this.updateFontResources();
  }

  private validationInputs(): Array<HTMLInputElement | HTMLTextAreaElement> {
    return [
      this.labelInputElement,
      this.textInputElement,
      this.familyInputElement,
      this.sizeInputElement,
      this.weightInputElement,
      this.lineHeightInputElement,
    ];
  }

  private count(value: string): number | null {
    return this.segmenter
      ? Array.from(this.segmenter.segment(value)).length
      : null;
  }

  private readTypography(): Typography | null {
    const previous = this.acceptedData;
    if (!previous) return null;

    const size = readNumber(this.sizeInputElement);
    const weight = readNumber(this.weightInputElement);
    const lineHeight = readNumber(this.lineHeightInputElement);

    for (const [input, value] of [
      [this.sizeInputElement, size],
      [this.weightInputElement, weight],
      [this.lineHeightInputElement, lineHeight],
    ] as const) {
      input.setAttribute("aria-invalid", String(value === null));
    }

    if (size === null || weight === null || lineHeight === null) {
      return null;
    }

    const selectedSource = this.fontSelectElement.value;

    let font: Typography["font"];

    if (selectedSource === "local" || selectedSource === "google") {
      /*
       * Selecting a resource editor does not apply its draft.
       * Keep the accepted font until a successful load is
       * explicitly committed by the application.
       *
       * Already accepted local/Google descriptions are preserved
       * when changing size, weight, line-height or alignment.
       */
      font = copyTypography(previous.typography).font;
    } else if (selectedSource === "named") {
      font = {
        kind: "named",
        name: this.familyInputElement.value,
        fallback: "sans-serif",
      };
    } else {
      font = {
        kind: "generic",
        family: selectedSource as GenericFont,
      };
    }

    const typography: Typography = {
      font,
      size,
      weight,
      lineHeight,

      alignment: this.alignmentSelectElement.value as TextAlignment,
    };

    try {
      assertTypography(typography);
      return typography;
    } catch {
      if (selectedSource === "named") {
        this.familyInputElement.setAttribute("aria-invalid", "true");
      }

      return null;
    }
  }

  private processDraft(emit: boolean): void {
    const previous = this.acceptedData;
    if (!previous) return;

    for (const input of this.validationInputs()) {
      input.removeAttribute("aria-invalid");
    }

    const errors: ErrorCode[] = [];

    const labelCount = this.count(this.labelInputElement.value);
    const textCount = this.count(this.textInputElement.value);

    this.labelCountElement.textContent = `${labelCount ?? "—"} / 32`;
    this.textCountElement.textContent = `${textCount ?? "—"} / 512`;

    let labelValid = labelCount !== null;
    let textValid = textCount !== null;

    if (labelCount === null || textCount === null) {
      errors.push("segmenterUnavailable");
    } else {
      labelValid = labelCount <= 32;
      textValid = textCount <= 512;

      if (!labelValid) errors.push("invalidLabel");
      if (!textValid) errors.push("invalidText");
    }

    this.labelInputElement.setAttribute("aria-invalid", String(!labelValid));

    this.textInputElement.setAttribute("aria-invalid", String(!textValid));

    /*
     * Typography is checked even if either text is invalid.
     */
    const typography = this.readTypography();

    if (!typography) {
      errors.push("invalidTypography");
    }

    /*
     * Each accepted field/group preserves its own last valid value.
     * Invalid neighbouring drafts are not overwritten.
     */
    const next: TextEditorData = {
      content: {
        label: labelValid
          ? this.labelInputElement.value
          : previous.content.label,

        text: textValid ? this.textInputElement.value : previous.content.text,
      },

      typography: typography ?? previous.typography,

      customLabel: labelValid ? this.customLabelDraft : previous.customLabel,

      customText: textValid ? this.customTextDraft : previous.customText,
    };

    const changed = !equal(next, previous);

    this.acceptedData = copyData(next);
    this.errors = errors;
    this.validValue = errors.length === 0;

    this.renderError();

    /*
     * Notify accepted changes before publishing validity:
     * the application then sees one consistent accepted snapshot.
     */
    if (emit && changed) {
      const detail: TextChangeDetail = {
        data: copyData(next),
      };

      this.dispatchEvent(
        new CustomEvent<TextChangeDetail>("sample-text-change", {
          bubbles: true,
          detail,
        }),
      );
    }

    this.publishValidity();
  }

  private publishValidity(): void {
    if (this.lastReportedValidity === this.validValue) return;

    this.lastReportedValidity = this.validValue;

    this.dispatchEvent(
      new CustomEvent("editor-validity-change", {
        bubbles: true,
        detail: {
          editor: "text",
          valid: this.validValue,
        },
      }),
    );
  }

  private updateFontVisibility(): void {
    const source = this.fontSelectElement.value;

    this.familyField.root.hidden = source !== "named";

    this.localFontPickerElement.hidden = source !== "local";

    this.googleFontPickerElement.hidden = source !== "google";
  }

  private acceptedGoogleRequest(): GoogleFontRequest | null {
    const font = this.acceptedData?.typography.font;

    return font?.kind === "google"
      ? {
          family: font.description.family,
          weight: font.description.requestedWeight,
        }
      : null;
  }

  private updateFontResources(): void {
    const labels = this.labelsValue;
    if (!labels) return;

    this.localFontPickerElement.value = {
      loading: this.fontResourceValue.loading,
      resourceStatus: this.fontResourceValue.status,
      labels: labels.localFontPicker,
    };

    this.googleFontPickerElement.value = {
      loading: this.googleFontResourceValue.loading,
      resourceStatus: this.googleFontResourceValue.status,

      request: this.acceptedGoogleRequest(),

      labels: labels.googleFontPicker,
    };
  }

  private updateLabels(): void {
    const labels = this.labelsValue;
    if (!labels) return;

    this.summaryElement.textContent = labels.summary;

    this.labelField.labelElement.textContent = labels.label;
    this.textField.labelElement.textContent = labels.text;

    this.restoreContentButton.textContent = labels.restoreContent;
    this.restoreTypographyButton.textContent = labels.restoreTypography;

    this.fontField.labelElement.textContent = labels.font;
    this.familyField.labelElement.textContent = labels.familyName;

    const fontLabels: Record<(typeof FONT_OPTIONS)[number], string> = {
      "system-ui": labels.systemUI,
      "sans-serif": labels.sansSerif,
      serif: labels.serif,
      monospace: labels.monospace,
      named: labels.namedFont,
      local: labels.localFont,
      google: labels.googleFont,
    };

    for (const [name, option] of this.fontOptions) {
      option.textContent = fontLabels[name as keyof typeof fontLabels];
    }

    this.fontHintElement.textContent = labels.fontHint;

    this.sizeField.labelElement.textContent = labels.size;
    this.weightField.labelElement.textContent = labels.weight;

    this.lineHeightField.labelElement.textContent = labels.lineHeight;
    this.alignmentField.labelElement.textContent = labels.alignment;

    this.alignmentOptions.get("start")!.textContent = labels.alignStart;

    this.alignmentOptions.get("center")!.textContent = labels.alignCenter;

    this.alignmentOptions.get("end")!.textContent = labels.alignEnd;

    this.weightHintElement.textContent = labels.weightHint;

    this.updateFontResources();

    this.renderError();
  }

  private renderError(): void {
    const labels = this.labelsValue;

    if (!labels || this.errors.length === 0) {
      this.errorElement.textContent = "";
      this.errorElement.hidden = true;
      this.detailsElement.removeAttribute("data-invalid");
      return;
    }

    this.errorElement.textContent = [
      ...this.errors.map((code) => labels[code]),
      labels.previousValuesShown,
    ].join(" ");

    this.errorElement.hidden = false;

    /*
     * A subsequent styling pass will make the closed summary's
     * error state visible without relying on color alone.
     */
    this.detailsElement.dataset.invalid = "true";
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Text editor has been disposed");
    }
  }
}
