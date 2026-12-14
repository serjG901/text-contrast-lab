import { copyColor, parseHex, toCSS } from "../../domain/colors/srgb";

import type { ColorInput } from "../../domain/colors/srgb";

import {
  copyPalettePath,
  createPalette,
  MAX_PALETTE_COLORS,
  PaletteError,
} from "../../domain/palette/palette";

import type { CustomPalette } from "../../domain/palette/palette";

import { ColorField } from "../../ui/color-field/color-field";

import type { ColorFieldLabels } from "../../ui/color-field/color-field";

export interface CustomPaletteLabels {
  add: string;
  remove: string;
  name: string;

  empty: string;
  unnamed: string;
  colorError: string;
  invalidName: string;
  limitReached: string;

  individualAlpha: string;

  colorField: ColorFieldLabels;
}

export interface CustomPaletteDraftDetail {
  readonly valid: boolean;
  readonly definition: CustomPalette | null;
}

interface DraftRow {
  readonly id: string;
  readonly path: readonly string[] | undefined;

  name: string;
  input: ColorInput;

  colorValid: boolean;

  readonly rootElement: HTMLDivElement;
  readonly detailsElement: HTMLDetailsElement;

  readonly summaryElement: HTMLElement;
  readonly summaryNameElement: HTMLSpanElement;
  readonly summaryColorElement: HTMLElement;
  readonly summaryErrorElement: HTMLSpanElement;

  readonly nameLabelElement: HTMLSpanElement;
  readonly nameInputElement: HTMLInputElement;

  readonly colorHostElement: HTMLDivElement;
  readonly removeButtonElement: HTMLButtonElement;

  colorField: ColorField | null;

  readonly events: AbortController;
}

let nextEditorId = 0;

function copyInput(input: ColorInput): ColorInput {
  return {
    notation: input.notation,
    color: copyColor(input.color),
  };
}

function validName(name: string): boolean {
  /*
   * Matches the palette domain's technical name limit.
   * An empty name is allowed and displayed with a localized label.
   */
  return Array.from(name).length <= 100;
}

export class CustomPaletteEditor extends HTMLElement {
  private initialized = false;
  private disposed = false;

  private listeners: AbortController | null = null;
  private labelsValue: CustomPaletteLabels | null = null;

  private readonly editorId = ++nextEditorId;
  private nextRowId = 0;

  private readonly rows: DraftRow[] = [];

  private readonly listElement = document.createElement("div");

  private readonly emptyElement = document.createElement("p");

  private readonly alphaHintElement = document.createElement("p");

  private readonly addButtonElement = document.createElement("button");

  private readonly errorElement = document.createElement("p");

  private limitError = false;

  set labels(value: CustomPaletteLabels) {
    this.assertActive();

    this.labelsValue = structuredClone(value);

    if (this.initialized) {
      this.updateLabels();
    }
  }

  get count(): number {
    return this.rows.length;
  }

  get valid(): boolean {
    return (
      this.rows.length > 0 &&
      this.rows.every((row) => validName(row.name) && row.colorValid)
    );
  }

  get definition(): CustomPalette | null {
    if (!this.valid) return null;

    return {
      kind: "custom",

      colors: this.rows.map((row) => {
        const path = copyPalettePath(row.path);

        return {
          id: row.id,
          name: row.name,
          input: copyInput(row.input),

          ...(path === undefined ? {} : { path }),
        };
      }),
    };
  }

  connectedCallback(): void {
    this.assertActive();

    this.initialize();
    this.bindEvents();
    this.updateLabels();
  }

  disconnectedCallback(): void {
    this.listeners?.abort();
    this.listeners = null;
  }

  /**
   * Explicit replacement for an importer or project restore.
   *
   * Validates the complete input and prepares detached rows before
   * replacing current rows. Existing invalid drafts are intentionally
   * discarded by this explicit replacement.
   *
   * Incoming ids are validated within the input list, but local row
   * ids are assigned by this editor.
   *
   * An empty list explicitly clears the editor.
   * Does not apply the palette to results or move focus.
   */
  replaceColors(colors: CustomPalette["colors"]): void {
    this.assertActive();

    const prepared = this.prepareRows(colors);

    this.initialize();
    this.releaseRows();

    this.attachRows(prepared);

    this.limitError = false;

    this.updateLabels();
    this.publishDraft();
  }

  /**
   * Explicit addition without rebuilding existing rows.
   *
   * Existing invalid drafts remain intact and still prevent Apply.
   * The combined row count includes those invalid drafts.
   *
   * Incoming ids need only be unique within the input list:
   * this editor assigns fresh local ids on every addition.
   *
   * An empty list is a no-op.
   * Does not apply the palette to results or move focus.
   */
  addColors(colors: CustomPalette["colors"]): void {
    this.assertActive();

    if (colors.length === 0) return;

    if (this.rows.length + colors.length > MAX_PALETTE_COLORS) {
      throw new PaletteError("too-many-colors");
    }

    const prepared = this.prepareRows(colors);

    this.initialize();
    this.attachRows(prepared);

    this.limitError = false;

    this.updateLabels();
    this.publishDraft();
  }

  dispose(): void {
    if (this.disposed) return;

    this.listeners?.abort();
    this.releaseRows();

    this.remove();
    this.disposed = true;
  }

  private initialize(): void {
    if (this.initialized) return;

    this.classList.add("tcl-custom-palette-editor");

    this.listElement.className = "tcl-custom-palette-editor__list";

    this.emptyElement.className = "hint";
    this.alphaHintElement.className = "hint";

    this.addButtonElement.type = "button";
    this.addButtonElement.classList.add("button");

    this.errorElement.className = "tcl-custom-palette-editor__error";

    this.errorElement.setAttribute("role", "status");
    this.errorElement.hidden = true;

    this.append(
      this.alphaHintElement,
      this.listElement,
      this.emptyElement,
      this.addButtonElement,
      this.errorElement,
    );

    this.initialized = true;
  }

  private bindEvents(): void {
    this.listeners?.abort();
    this.listeners = new AbortController();

    this.addButtonElement.addEventListener(
      "click",
      () => {
        if (this.rows.length >= MAX_PALETTE_COLORS) {
          this.limitError = true;
          this.updateState();
          return;
        }

        const row = this.createRow("", parseHex("#808080"));

        this.attachRows([row]);

        row.detailsElement.open = true;
        this.ensureColorField(row);

        this.limitError = false;

        this.updateLabels();
        this.publishDraft();

        row.nameInputElement.focus();
      },
      { signal: this.listeners.signal },
    );
  }

  private prepareRows(colors: CustomPalette["colors"]): DraftRow[] {
    /*
     * An empty editor is permitted even though an empty palette
     * cannot be applied.
     */
    const accepted =
      colors.length === 0
        ? []
        : createPalette({
            kind: "custom",
            colors,
          });

    const prepared: DraftRow[] = [];
    const previousNextRowId = this.nextRowId;

    try {
      for (const entry of accepted) {
        prepared.push(this.createRow(entry.name, entry.input, entry.path));
      }
    } catch (error) {
      for (const row of prepared) {
        this.releaseRow(row);
      }

      this.nextRowId = previousNextRowId;
      throw error;
    }

    return prepared;
  }

  private attachRows(rows: readonly DraftRow[]): void {
    const fragment = document.createDocumentFragment();

    for (const row of rows) {
      fragment.append(row.rootElement);
    }

    this.listElement.append(fragment);

    for (const row of rows) {
      this.rows.push(row);
    }
  }

  private createRow(
    name: string,
    input: ColorInput,
    path?: readonly string[],
  ): DraftRow {
    /*
     * Copy data before allocating row resources.
     * A row never shares mutable source coordinates or path arrays.
     */
    const acceptedInput = copyInput(input);
    const acceptedPath = copyPalettePath(path);

    const id = `custom-${this.editorId}-${++this.nextRowId}`;

    const rootElement = document.createElement("div");
    rootElement.className = "tcl-custom-palette-editor__row";

    const detailsElement = document.createElement("details");

    const summaryElement = document.createElement("summary");

    const summaryNameElement = document.createElement("span");
    summaryNameElement.dir = "auto";
    summaryNameElement.setAttribute("translate", "no");

    const summaryColorElement = document.createElement("code");
    summaryColorElement.setAttribute("translate", "no");

    const summaryErrorElement = document.createElement("span");
    summaryErrorElement.className = "tcl-custom-palette-editor__row-error";

    summaryErrorElement.hidden = true;

    summaryElement.append(
      summaryNameElement,
      document.createTextNode(" · "),
      summaryColorElement,
      document.createTextNode(" "),
      summaryErrorElement,
    );

    const nameRoot = document.createElement("label");
    nameRoot.className = "field";

    const nameLabelElement = document.createElement("span");

    const nameInputElement = document.createElement("input");
    nameInputElement.type = "text";
    nameInputElement.value = name;
    nameInputElement.autocomplete = "off";
    nameInputElement.dir = "auto";
    nameInputElement.setAttribute("translate", "no");

    nameRoot.append(nameLabelElement, nameInputElement);

    const colorHostElement = document.createElement("div");
    colorHostElement.className = "tcl-custom-palette-editor__color";

    detailsElement.append(summaryElement, nameRoot, colorHostElement);

    const removeButtonElement = document.createElement("button");
    removeButtonElement.type = "button";
    removeButtonElement.classList.add("button");

    rootElement.append(detailsElement, removeButtonElement);

    const row: DraftRow = {
      id,
      path: acceptedPath,
      name,
      input: acceptedInput,
      colorValid: true,

      rootElement,
      detailsElement,

      summaryElement,
      summaryNameElement,
      summaryColorElement,
      summaryErrorElement,

      nameLabelElement,
      nameInputElement,

      colorHostElement,
      removeButtonElement,

      colorField: null,
      events: new AbortController(),
    };

    const { signal } = row.events;

    nameInputElement.addEventListener(
      "input",
      () => {
        row.name = nameInputElement.value;

        this.updateRow(row);
        this.publishDraft();
      },
      { signal },
    );

    detailsElement.addEventListener(
      "toggle",
      () => {
        if (detailsElement.open) {
          this.ensureColorField(row);
        }
      },
      { signal },
    );

    colorHostElement.addEventListener(
      "color-field-draft-change",
      () => {
        row.colorValid = row.colorField?.valid ?? true;

        this.updateRow(row);
        this.publishDraft();
      },
      { signal },
    );

    removeButtonElement.addEventListener("click", () => this.removeRow(row), {
      signal,
    });

    this.updateRow(row);

    return row;
  }

  private ensureColorField(row: DraftRow): void {
    if (row.colorField) return;

    row.colorField = new ColorField({
      allowAlpha: true,

      onChange: (input) => {
        /*
         * Publish after ColorField's explicit draft event,
         * when its validation pass is complete.
         */
        row.input = copyInput(input);
      },
    });

    row.colorField.setValue(row.input);

    if (this.labelsValue) {
      row.colorField.setLabels(this.labelsValue.colorField);
    }

    row.colorHostElement.append(row.colorField.element);
  }

  private removeRow(row: DraftRow): void {
    const index = this.rows.indexOf(row);
    if (index === -1) return;

    this.releaseRow(row);
    this.rows.splice(index, 1);

    this.limitError = false;
    this.updateState();
    this.publishDraft();

    const neighbour = this.rows[index] ?? this.rows[index - 1];

    if (neighbour) {
      neighbour.removeButtonElement.focus();
    } else {
      this.addButtonElement.focus();
    }
  }

  private updateRow(row: DraftRow): void {
    const labels = this.labelsValue;
    const nameValid = validName(row.name);

    row.nameInputElement.setAttribute("aria-invalid", String(!nameValid));

    row.summaryNameElement.textContent =
      row.name.trim() || labels?.unnamed || "—";

    /*
     * Exact accepted representation, not quantized display HEX.
     * An invalid local color draft remains inside ColorField.
     */
    row.summaryColorElement.textContent = toCSS(row.input.color);

    const problems: string[] = [];

    if (labels) {
      if (!nameValid) problems.push(labels.invalidName);
      if (!row.colorValid) problems.push(labels.colorError);
    }

    row.summaryErrorElement.textContent = problems.join(" ");

    row.summaryErrorElement.hidden = problems.length === 0;

    if (labels) {
      row.nameLabelElement.textContent = labels.name;
      row.removeButtonElement.textContent = labels.remove;
    }
  }

  private updateLabels(): void {
    const labels = this.labelsValue;

    if (labels) {
      this.emptyElement.textContent = labels.empty;
      this.alphaHintElement.textContent = labels.individualAlpha;
      this.addButtonElement.textContent = labels.add;
    }

    for (const row of this.rows) {
      if (labels && row.colorField) {
        row.colorField.setLabels(labels.colorField);
      }

      this.updateRow(row);
    }

    this.updateState();
  }

  private updateState(): void {
    this.emptyElement.hidden = this.rows.length > 0;

    this.addButtonElement.disabled = this.rows.length >= MAX_PALETTE_COLORS;

    this.errorElement.textContent =
      this.limitError && this.labelsValue ? this.labelsValue.limitReached : "";

    this.errorElement.hidden = this.errorElement.textContent === "";
  }

  private publishDraft(): void {
    this.updateState();

    const detail: CustomPaletteDraftDetail = {
      valid: this.valid,
      definition: this.definition,
    };

    this.dispatchEvent(
      new CustomEvent<CustomPaletteDraftDetail>("custom-palette-draft-change", {
        bubbles: true,
        detail,
      }),
    );
  }

  private releaseRow(row: DraftRow): void {
    row.events.abort();
    row.colorField?.dispose();
    row.rootElement.remove();
  }

  private releaseRows(): void {
    for (const row of this.rows) {
      this.releaseRow(row);
    }

    this.rows.length = 0;
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Custom palette editor has been disposed");
    }
  }
}
