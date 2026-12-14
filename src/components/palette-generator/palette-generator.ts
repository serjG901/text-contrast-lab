import type { HSLPalette, RGBPalette } from "../../domain/palette/palette";

export type GeneratorDefinition = HSLPalette | RGBPalette;

export interface GeneratorDraftDetail {
  readonly valid: boolean;

  /**
   * Null for an invalid draft.
   * Previous applied palette is not changed by this event.
   */
  readonly definition: GeneratorDefinition | null;
}

export interface PaletteGeneratorLabels {
  source: string;
  hsl: string;
  rgb: string;

  hueStep: string;
  lightnessStep: string;
  saturation: string;
  channelStep: string;

  opacity: string;
  references: string;

  referencesHint: string;
  generationHint: string;

  invalidNumber: string;
  sizeHint: string;
}

type FieldKey =
  | "hueStep"
  | "lightnessStep"
  | "saturation"
  | "channelStep"
  | "opacity";

interface FieldDefinition {
  readonly initial: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly integer: boolean;
}

interface NumericField {
  readonly rootElement: HTMLLabelElement;
  readonly labelElement: HTMLSpanElement;
  readonly inputElement: HTMLInputElement;
}

const FIELDS: Record<FieldKey, FieldDefinition> = {
  hueStep: {
    initial: 30,
    min: 1,
    max: 360,
    step: 1,
    integer: true,
  },

  lightnessStep: {
    initial: 10,
    min: 1,
    max: 100,
    step: 1,
    integer: true,
  },

  saturation: {
    initial: 75,
    min: 0,
    max: 100,
    step: 1,
    integer: false,
  },

  channelStep: {
    initial: 51,
    min: 1,
    max: 255,
    step: 1,
    integer: true,
  },

  opacity: {
    initial: 100,
    min: 0,
    max: 100,
    step: 10,
    integer: false,
  },
};

let nextGeneratorId = 0;

function numericField(key: FieldKey, errorId: string): NumericField {
  const definition = FIELDS[key];

  const rootElement = document.createElement("label");
  rootElement.className = "field";

  const labelElement = document.createElement("span");
  const inputElement = document.createElement("input");

  inputElement.type = "number";
  inputElement.value = String(definition.initial);
  inputElement.min = String(definition.min);
  inputElement.max = String(definition.max);
  inputElement.step = String(definition.step);
  inputElement.required = true;

  inputElement.setAttribute("aria-describedby", errorId);

  rootElement.append(labelElement, inputElement);

  return {
    rootElement,
    labelElement,
    inputElement,
  };
}

function readField(
  input: HTMLInputElement,
  definition: FieldDefinition,
): number | null {
  if (input.value.trim() === "" || input.validity.badInput) {
    return null;
  }

  const value = input.valueAsNumber;

  if (
    !Number.isFinite(value) ||
    value < definition.min ||
    value > definition.max ||
    (definition.integer && !Number.isInteger(value))
  ) {
    return null;
  }

  /*
   * Fractional saturation and opacity are accepted independently
   * of the convenient native spinner step.
   */
  return value;
}

export class PaletteGenerator extends HTMLElement {
  private initialized = false;
  private disposed = false;

  private listeners: AbortController | null = null;
  private labelsValue: PaletteGeneratorLabels | null = null;

  private validValue = true;
  private definitionValue: GeneratorDefinition | null = null;

  private readonly sourceLabelElement = document.createElement("label");

  private readonly sourceTextElement = document.createElement("span");

  private readonly sourceSelectElement = document.createElement("select");

  private readonly hslOptionElement = document.createElement("option");

  private readonly rgbOptionElement = document.createElement("option");

  private readonly hslFieldsElement = document.createElement("div");

  private readonly rgbFieldsElement = document.createElement("div");

  private readonly sharedFieldsElement = document.createElement("div");

  private readonly referencesLabelElement = document.createElement("label");

  private readonly referencesInputElement = document.createElement("input");

  private readonly referencesTextElement = document.createElement("span");

  private readonly referencesHintElement = document.createElement("p");

  private readonly generationHintElement = document.createElement("p");

  private readonly sizeHintElement = document.createElement("p");

  private readonly errorElement = document.createElement("p");

  private readonly fields = new Map<FieldKey, NumericField>();

  constructor() {
    super();

    const errorId = `tcl-generator-error-${++nextGeneratorId}`;

    this.errorElement.id = errorId;

    for (const key of Object.keys(FIELDS) as FieldKey[]) {
      this.fields.set(key, numericField(key, errorId));
    }

    /*
     * Initialize both data and controls without requiring
     * an application render or generating palette entries.
     */
    this.sourceSelectElement.value = "";
  }

  set labels(value: PaletteGeneratorLabels) {
    this.assertActive();

    this.labelsValue = { ...value };

    if (this.initialized) {
      this.updateLabels();
    }
  }

  get valid(): boolean {
    return this.validValue;
  }

  get definition(): GeneratorDefinition | null {
    return this.definitionValue ? { ...this.definitionValue } : null;
  }

  connectedCallback(): void {
    this.assertActive();

    this.initialize();
    this.bindEvents();

    this.updateLabels();
    this.validateDraft(false);
  }

  disconnectedCallback(): void {
    this.listeners?.abort();
    this.listeners = null;
  }

  /**
   * Explicit scoped reset.
   *
   * Replaces all generator drafts, including inactive fields
   * and invalid input. Does not generate palette entries.
   *
   * Does not affect custom colors or applied results.
   * Emits one draft notification after all controls are reset.
   */
  resetDefaults(): void {
    this.assertActive();
    this.initialize();

    this.sourceSelectElement.value = "hsl";

    for (const [key, field] of this.fields) {
      field.inputElement.value = String(FIELDS[key].initial);
    }

    this.referencesInputElement.checked = true;

    this.validateDraft(true);
  }

  dispose(): void {
    if (this.disposed) return;

    this.listeners?.abort();
    this.remove();

    this.disposed = true;
  }

  private initialize(): void {
    if (this.initialized) return;

    this.classList.add("tcl-palette-generator");

    this.sourceLabelElement.className = "field";

    this.hslOptionElement.value = "hsl";
    this.rgbOptionElement.value = "rgb";

    this.sourceSelectElement.append(
      this.hslOptionElement,
      this.rgbOptionElement,
    );

    this.sourceSelectElement.value = "hsl";

    this.sourceLabelElement.append(
      this.sourceTextElement,
      this.sourceSelectElement,
    );

    this.hslFieldsElement.className = "fields";
    this.rgbFieldsElement.className = "fields";
    this.sharedFieldsElement.className = "fields";

    for (const key of ["hueStep", "lightnessStep", "saturation"] as const) {
      this.hslFieldsElement.append(this.fields.get(key)!.rootElement);
    }

    this.rgbFieldsElement.append(this.fields.get("channelStep")!.rootElement);

    this.sharedFieldsElement.append(this.fields.get("opacity")!.rootElement);

    this.referencesLabelElement.className = "check";
    this.referencesInputElement.type = "checkbox";
    this.referencesInputElement.checked = true;

    this.referencesLabelElement.append(
      this.referencesInputElement,
      this.referencesTextElement,
    );

    for (const element of [
      this.referencesHintElement,
      this.generationHintElement,
      this.sizeHintElement,
    ]) {
      element.className = "hint";
    }

    this.errorElement.className = "tcl-palette-generator__error";

    this.errorElement.setAttribute("role", "status");
    this.errorElement.hidden = true;

    this.append(
      this.sourceLabelElement,
      this.hslFieldsElement,
      this.rgbFieldsElement,
      this.sharedFieldsElement,

      this.referencesLabelElement,
      this.referencesHintElement,

      this.generationHintElement,
      this.sizeHintElement,
      this.errorElement,
    );

    this.initialized = true;
  }

  private bindEvents(): void {
    this.listeners?.abort();
    this.listeners = new AbortController();

    const { signal } = this.listeners;

    this.sourceSelectElement.addEventListener(
      "change",
      () => this.validateDraft(true),
      { signal },
    );

    for (const field of this.fields.values()) {
      field.inputElement.addEventListener(
        "input",
        () => this.validateDraft(true),
        { signal },
      );
    }

    this.referencesInputElement.addEventListener(
      "change",
      () => this.validateDraft(true),
      { signal },
    );
  }

  private validateDraft(emit: boolean): void {
    const hsl = this.sourceSelectElement.value === "hsl";

    this.hslFieldsElement.hidden = !hsl;
    this.rgbFieldsElement.hidden = hsl;

    /*
     * Reset inactive error presentation.
     * Their draft values are retained.
     */
    for (const field of this.fields.values()) {
      field.inputElement.removeAttribute("aria-invalid");
    }

    const activeKeys: readonly FieldKey[] = hsl
      ? ["hueStep", "lightnessStep", "saturation", "opacity"]
      : ["channelStep", "opacity"];

    const values = new Map<FieldKey, number>();
    let valid = true;

    for (const key of activeKeys) {
      const field = this.fields.get(key)!;
      const value = readField(field.inputElement, FIELDS[key]);

      field.inputElement.setAttribute("aria-invalid", String(value === null));

      if (value === null) {
        valid = false;
      } else {
        values.set(key, value);
      }
    }

    this.validValue = valid;

    this.definitionValue = !valid
      ? null
      : hsl
        ? {
            kind: "hsl",

            hueStep: values.get("hueStep")!,
            lightnessStep: values.get("lightnessStep")!,
            saturation: values.get("saturation")!,

            alpha: values.get("opacity")! / 100,
            references: this.referencesInputElement.checked,
          }
        : {
            kind: "rgb",

            channelStep: values.get("channelStep")!,

            alpha: values.get("opacity")! / 100,
            references: this.referencesInputElement.checked,
          };

    this.renderError();

    if (!emit) return;

    const detail: GeneratorDraftDetail = {
      valid: this.validValue,
      definition: this.definition,
    };

    this.dispatchEvent(
      new CustomEvent<GeneratorDraftDetail>("palette-generator-draft-change", {
        bubbles: true,
        detail,
      }),
    );
  }

  private updateLabels(): void {
    const labels = this.labelsValue;
    if (!labels) return;

    this.sourceTextElement.textContent = labels.source;

    this.hslOptionElement.textContent = labels.hsl;
    this.rgbOptionElement.textContent = labels.rgb;

    for (const [key, field] of this.fields) {
      field.labelElement.textContent = labels[key];
    }

    this.referencesTextElement.textContent = labels.references;

    this.referencesHintElement.textContent = labels.referencesHint;

    this.generationHintElement.textContent = labels.generationHint;

    this.sizeHintElement.textContent = labels.sizeHint;

    this.renderError();
  }

  private renderError(): void {
    this.errorElement.hidden = this.validValue;

    this.errorElement.textContent =
      !this.validValue && this.labelsValue
        ? this.labelsValue.invalidNumber
        : "";
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Palette generator has been disposed");
    }
  }
}
