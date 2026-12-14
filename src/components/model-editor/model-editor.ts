import { copyVariant } from "../../domain/experiment/configuration";

import type { WeightedVariant } from "../../domain/experiment/configuration";

import {
  assertWeightedModel,
  originalModel,
} from "../../domain/models/weighted-rgb";

import type { WeightedRGBModel } from "../../domain/models/weighted-rgb";

import { defaultTextPaints } from "../../domain/experiment/evaluate";

import { requireOpaque } from "../../domain/colors/srgb";

import { ColorField } from "../../ui/color-field/color-field";

import type { ColorFieldLabels } from "../../ui/color-field/color-field";

type NumberKey = "red" | "green" | "blue" | "threshold" | "exponent";

export type ModelAction =
  | "pin"
  | "restore-pinned"
  | "replace-pinned"
  | "remove-pinned";

export interface ModelEditorLabels {
  red: string;
  green: string;
  blue: string;
  threshold: string;
  exponent: string;
  power: string;

  originalPreset: string;
  resetPaints: string;

  paintsSummary: string;
  paintsHint: string;

  pin: string;
  restorePinned: string;
  replacePinned: string;
  removePinned: string;

  blackCondition: string;

  invalidModel: string;
  invalidPaints: string;
  previousValuesShown: string;

  lightPaint: ColorFieldLabels;
  darkPaint: ColorFieldLabels;
}

export interface ModelEditorValue {
  readonly current: WeightedVariant;
  readonly hasPinned: boolean;
  readonly labels: ModelEditorLabels;
}

export interface ModelChangeDetail {
  readonly current: WeightedVariant;
}

interface NumberField {
  readonly rootElement: HTMLLabelElement;
  readonly textElement: HTMLSpanElement;
  readonly inputElement: HTMLInputElement;
}

interface NumberDefinition {
  readonly min: number;
  readonly max: number;
}

const DEFINITIONS: Record<NumberKey, NumberDefinition> = {
  red: { min: 0, max: 100 },
  green: { min: 0, max: 100 },
  blue: { min: 0, max: 100 },
  threshold: { min: 0, max: 1 },
  exponent: { min: 0.2, max: 5 },
};

let nextModelEditorId = 0;

function createNumberField(key: NumberKey, errorId: string): NumberField {
  const definition = DEFINITIONS[key];

  const rootElement = document.createElement("label");
  rootElement.className = "field";

  const textElement = document.createElement("span");

  const inputElement = document.createElement("input");

  inputElement.type = "number";
  inputElement.min = String(definition.min);
  inputElement.max = String(definition.max);
  inputElement.step = "0.1";
  inputElement.required = true;

  inputElement.setAttribute("aria-describedby", errorId);

  rootElement.append(textElement, inputElement);

  return {
    rootElement,
    textElement,
    inputElement,
  };
}

function readNumber(
  input: HTMLInputElement,
  definition: NumberDefinition,
): number | null {
  if (input.value.trim() === "" || input.validity.badInput) {
    return null;
  }

  const value = input.valueAsNumber;

  return Number.isFinite(value) &&
    value >= definition.min &&
    value <= definition.max
    ? value
    : null;
}

function describeModel(model: WeightedRGBModel, condition: string): string {
  const terms = model.weights.flatMap((weight, index) => {
    if (weight === 0) return [];

    const channel = "rgb"[index];

    const value = model.power.enabled
      ? `${channel}^${model.power.exponent}`
      : channel;

    return [weight === 1 ? value : `${weight}·${value}`];
  });

  const denominator = model.weights
    .filter((weight) => weight !== 0)
    .join(" + ");

  return (
    `S = (${terms.join(" + ")}) / (${denominator}); ` +
    `${condition} ${model.threshold}`
  );
}

export class ModelEditor extends HTMLElement {
  private initialized = false;
  private disposed = false;

  private listeners: AbortController | null = null;

  private acceptedVariant: WeightedVariant | null = null;
  private labelsValue: ModelEditorLabels | null = null;

  private hasPinned = false;
  private validValue = true;
  private lastReportedValidity: boolean | null = null;

  private errorCode: "model" | "paints" | null = null;

  private readonly fieldsElement = document.createElement("div");
  private readonly fields = new Map<NumberKey, NumberField>();

  private readonly powerLabelElement = document.createElement("label");

  private readonly powerInputElement = document.createElement("input");

  private readonly powerTextElement = document.createElement("span");

  private readonly formulaElement = document.createElement("code");

  private readonly errorElement = document.createElement("p");

  private readonly presetButtonElement = document.createElement("button");

  private readonly paintsDetailsElement = document.createElement("details");

  private readonly paintsSummaryElement = document.createElement("summary");

  private readonly paintsHintElement = document.createElement("p");

  private readonly paintsFieldsElement = document.createElement("div");

  private readonly resetPaintsButtonElement = document.createElement("button");

  private readonly pinButtonElement = document.createElement("button");

  private readonly restoreButtonElement = document.createElement("button");

  private readonly replaceButtonElement = document.createElement("button");

  private readonly removeButtonElement = document.createElement("button");

  private readonly lightField: ColorField;
  private readonly darkField: ColorField;

  private paintsDraft: WeightedVariant["paints"] | null = null;

  constructor() {
    super();

    const errorId = `tcl-model-editor-error-${++nextModelEditorId}`;

    this.errorElement.id = errorId;

    for (const key of Object.keys(DEFINITIONS) as NumberKey[]) {
      this.fields.set(key, createNumberField(key, errorId));
    }

    this.lightField = new ColorField({
      allowAlpha: false,

      onChange: (input) => {
        if (!this.paintsDraft) return;

        this.paintsDraft = {
          ...this.paintsDraft,
          light: requireOpaque(input.color),
        };
      },
    });

    this.darkField = new ColorField({
      allowAlpha: false,

      onChange: (input) => {
        if (!this.paintsDraft) return;

        this.paintsDraft = {
          ...this.paintsDraft,
          dark: requireOpaque(input.color),
        };
      },
    });
  }

  set value(value: ModelEditorValue) {
    this.assertActive();

    const next = copyVariant(value.current);

    const changed =
      this.acceptedVariant === null ||
      JSON.stringify(next) !== JSON.stringify(this.acceptedVariant);

    this.labelsValue = structuredClone(value.labels);
    this.hasPinned = value.hasPinned;

    if (changed) {
      this.acceptedVariant = next;
    }

    if (this.isConnected) {
      this.initialize();

      if (changed) {
        this.syncAcceptedVariant();
      }

      this.updateLabels();
      this.updateActions();
    }
  }

  get valid(): boolean {
    return this.validValue;
  }

  connectedCallback(): void {
    this.assertActive();

    this.initialize();
    this.bindEvents();

    if (this.acceptedVariant) {
      this.syncAcceptedVariant();
    }

    this.updateLabels();
    this.updateActions();
  }

  disconnectedCallback(): void {
    this.listeners?.abort();
    this.listeners = null;
  }

  dispose(): void {
    if (this.disposed) return;

    this.listeners?.abort();

    this.lightField.dispose();
    this.darkField.dispose();

    this.remove();
    this.disposed = true;
  }

  private initialize(): void {
    if (this.initialized) return;

    this.classList.add("tcl-model-editor");

    this.fieldsElement.className = "fields";

    for (const key of ["red", "green", "blue", "threshold"] as const) {
      this.fieldsElement.append(this.fields.get(key)!.rootElement);
    }

    this.powerLabelElement.className = "check";
    this.powerInputElement.type = "checkbox";

    this.powerLabelElement.append(
      this.powerInputElement,
      this.powerTextElement,
    );

    this.fieldsElement.append(
      this.powerLabelElement,
      this.fields.get("exponent")!.rootElement,
    );

    const formulaLine = document.createElement("p");
    formulaLine.className = "tcl-model-editor__formula";

    this.formulaElement.setAttribute("translate", "no");
    formulaLine.append(this.formulaElement);

    this.errorElement.className = "tcl-model-editor__error";
    this.errorElement.setAttribute("role", "status");
    this.errorElement.hidden = true;

    this.paintsDetailsElement.className = "tcl-model-editor__paints";

    this.paintsHintElement.className = "hint";

    this.paintsFieldsElement.className = "tcl-model-editor__paint-fields";

    this.paintsFieldsElement.append(
      this.lightField.element,
      this.darkField.element,
    );

    this.paintsDetailsElement.append(
      this.paintsSummaryElement,
      this.paintsHintElement,
      this.paintsFieldsElement,
      this.resetPaintsButtonElement,
    );

    const actions = document.createElement("div");
    actions.className = "tcl-model-editor__actions";

    for (const button of [
      this.presetButtonElement,
      this.resetPaintsButtonElement,
      this.pinButtonElement,
      this.restoreButtonElement,
      this.replaceButtonElement,
      this.removeButtonElement,
    ]) {
      button.type = "button";
      button.className = "button";
    }

    actions.append(
      this.presetButtonElement,
      this.pinButtonElement,
      this.restoreButtonElement,
      this.replaceButtonElement,
      this.removeButtonElement,
    );

    this.append(
      this.fieldsElement,
      formulaLine,
      this.errorElement,
      this.paintsDetailsElement,
      actions,
    );

    this.initialized = true;
  }

  private bindEvents(): void {
    this.listeners?.abort();
    this.listeners = new AbortController();

    const { signal } = this.listeners;

    this.fieldsElement.addEventListener(
      "input",
      () => {
        this.updatePowerAvailability();
        this.commitDraft();
      },
      { signal },
    );

    /*
     * Listen to completed ColorField processing,
     * not native input events from its internal controls.
     */
    this.paintsFieldsElement.addEventListener(
      "color-field-draft-change",
      () => this.commitDraft(),
      { signal },
    );

    this.presetButtonElement.addEventListener(
      "click",
      () => this.restoreOriginalModel(),
      { signal },
    );

    this.resetPaintsButtonElement.addEventListener(
      "click",
      () => this.restorePaints(),
      { signal },
    );

    this.pinButtonElement.addEventListener(
      "click",
      () => this.requestAction("pin"),
      { signal },
    );

    this.restoreButtonElement.addEventListener(
      "click",
      () => this.requestAction("restore-pinned"),
      { signal },
    );

    this.replaceButtonElement.addEventListener(
      "click",
      () => this.requestAction("replace-pinned"),
      { signal },
    );

    this.removeButtonElement.addEventListener(
      "click",
      () => this.requestAction("remove-pinned"),
      { signal },
    );
  }

  private syncAcceptedVariant(): void {
    const variant = this.acceptedVariant;
    if (!variant) return;

    const values: Record<NumberKey, number> = {
      red: variant.model.weights[0],
      green: variant.model.weights[1],
      blue: variant.model.weights[2],
      threshold: variant.model.threshold,
      exponent: variant.model.power.exponent,
    };

    for (const [key, field] of this.fields) {
      field.inputElement.value = String(values[key]);
      field.inputElement.removeAttribute("aria-invalid");
    }

    this.powerInputElement.checked = variant.model.power.enabled;

    this.paintsDraft = {
      light: requireOpaque(variant.paints.light),
      dark: requireOpaque(variant.paints.dark),
    };

    this.syncPaintFields();

    this.errorCode = null;
    this.validValue = true;

    this.updatePowerAvailability();
    this.updateFormula();
    this.renderError();
    this.updateActions();
    this.reportValidityState();
  }

  private syncPaintFields(): void {
    if (!this.paintsDraft) return;

    this.lightField.setValue({
      notation: "",
      color: this.paintsDraft.light,
    });

    this.darkField.setValue({
      notation: "",
      color: this.paintsDraft.dark,
    });
  }

  private updatePowerAvailability(): void {
    this.fields.get("exponent")!.inputElement.disabled =
      !this.powerInputElement.checked;
  }

  private readModel(): WeightedRGBModel | null {
    const previous = this.acceptedVariant;
    if (!previous) return null;

    const values = new Map<NumberKey, number>();
    let invalid = false;

    for (const [key, field] of this.fields) {
      if (key === "exponent" && !this.powerInputElement.checked) {
        values.set(key, previous.model.power.exponent);
        field.inputElement.removeAttribute("aria-invalid");
        continue;
      }

      const value = readNumber(field.inputElement, DEFINITIONS[key]);

      field.inputElement.setAttribute("aria-invalid", String(value === null));

      if (value === null) {
        invalid = true;
      } else {
        values.set(key, value);
      }
    }

    if (invalid) return null;

    const model: WeightedRGBModel = {
      kind: "weighted-rgb",
      version: 1,

      weights: [values.get("red")!, values.get("green")!, values.get("blue")!],

      threshold: values.get("threshold")!,

      power: {
        enabled: this.powerInputElement.checked,
        exponent: values.get("exponent")!,
      },
    };

    try {
      assertWeightedModel(model);
      return model;
    } catch {
      /*
       * The joint constraint "positive weight sum"
       * cannot be attributed to a single weight.
       */
      for (const key of ["red", "green", "blue"] as const) {
        this.fields.get(key)!.inputElement.setAttribute("aria-invalid", "true");
      }

      return null;
    }
  }

  private commitDraft(): void {
    if (!this.acceptedVariant || !this.paintsDraft) return;

    const model = this.readModel();

    if (!model) {
      this.rejectDraft("model");
      return;
    }

    if (!this.lightField.valid || !this.darkField.valid) {
      this.rejectDraft("paints");
      return;
    }

    const next = copyVariant({
      model,
      paints: this.paintsDraft,
    });

    const changed =
      JSON.stringify(next) !== JSON.stringify(this.acceptedVariant);

    /*
     * Commit before dispatching. An application echo of the
     * accepted value will not overwrite a focused draft.
     */
    this.acceptedVariant = next;

    this.errorCode = null;
    this.validValue = true;

    this.updateFormula();
    this.renderError();
    this.updateActions();

    if (changed) {
      this.emitChange();
    }

    this.reportValidityState();
  }

  private restoreOriginalModel(): void {
    if (!this.acceptedVariant) return;

    const model = originalModel();

    this.fields.get("red")!.inputElement.value = String(model.weights[0]);

    this.fields.get("green")!.inputElement.value = String(model.weights[1]);

    this.fields.get("blue")!.inputElement.value = String(model.weights[2]);

    this.fields.get("threshold")!.inputElement.value = String(model.threshold);

    this.fields.get("exponent")!.inputElement.value = String(
      model.power.exponent,
    );

    this.powerInputElement.checked = model.power.enabled;

    this.updatePowerAvailability();
    this.commitDraft();
  }

  private restorePaints(): void {
    this.paintsDraft = defaultTextPaints();
    this.syncPaintFields();
    this.commitDraft();
  }

  private emitChange(): void {
    if (!this.acceptedVariant) return;

    const detail: ModelChangeDetail = {
      current: copyVariant(this.acceptedVariant),
    };

    this.dispatchEvent(
      new CustomEvent<ModelChangeDetail>("model-change", {
        bubbles: true,
        detail,
      }),
    );
  }

  private requestAction(action: ModelAction): void {
    const needsCurrent = action === "pin" || action === "replace-pinned";

    if (needsCurrent && !this.validValue) return;

    if (action !== "pin" && !this.hasPinned) return;

    this.dispatchEvent(
      new CustomEvent("model-action", {
        bubbles: true,
        detail: { action },
      }),
    );
  }

  private rejectDraft(code: "model" | "paints"): void {
    this.errorCode = code;
    this.validValue = false;

    this.renderError();
    this.updateActions();
    this.reportValidityState();
  }

  private reportValidityState(): void {
    if (this.lastReportedValidity === this.validValue) return;

    this.lastReportedValidity = this.validValue;

    this.dispatchEvent(
      new CustomEvent("editor-validity-change", {
        bubbles: true,

        detail: {
          editor: "model",
          valid: this.validValue,
        },
      }),
    );
  }

  private updateFormula(): void {
    const variant = this.acceptedVariant;
    const labels = this.labelsValue;

    if (!variant || !labels) return;

    this.formulaElement.textContent = describeModel(
      variant.model,
      labels.blackCondition,
    );
  }

  private updateActions(): void {
    this.pinButtonElement.hidden = this.hasPinned;

    this.restoreButtonElement.hidden = !this.hasPinned;
    this.replaceButtonElement.hidden = !this.hasPinned;
    this.removeButtonElement.hidden = !this.hasPinned;

    this.pinButtonElement.disabled = !this.validValue;
    this.replaceButtonElement.disabled = !this.validValue;
  }

  private updateLabels(): void {
    const labels = this.labelsValue;
    if (!labels) return;

    for (const [key, field] of this.fields) {
      field.textElement.textContent = labels[key];
    }

    this.powerTextElement.textContent = labels.power;

    this.presetButtonElement.textContent = labels.originalPreset;

    this.resetPaintsButtonElement.textContent = labels.resetPaints;

    this.paintsSummaryElement.textContent = labels.paintsSummary;

    this.paintsHintElement.textContent = labels.paintsHint;

    this.pinButtonElement.textContent = labels.pin;
    this.restoreButtonElement.textContent = labels.restorePinned;
    this.replaceButtonElement.textContent = labels.replacePinned;
    this.removeButtonElement.textContent = labels.removePinned;

    this.lightField.setLabels(labels.lightPaint);
    this.darkField.setLabels(labels.darkPaint);

    this.updateFormula();
    this.renderError();
  }

  private renderError(): void {
    const labels = this.labelsValue;

    if (!labels || this.errorCode === null) {
      this.errorElement.textContent = "";
      this.errorElement.hidden = true;
      return;
    }

    const reason =
      this.errorCode === "model" ? labels.invalidModel : labels.invalidPaints;

    this.errorElement.textContent = `${reason} ${labels.previousValuesShown}`;

    this.errorElement.hidden = false;
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Model editor has been disposed");
    }
  }
}
