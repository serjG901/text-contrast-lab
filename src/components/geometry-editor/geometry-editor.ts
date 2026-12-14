import {
  assertGeometry,
  assertSampleKind,
  copyGeometry,
  defaultGeometry,
} from "../../domain/experiment/presentation";

import type {
  SampleGeometry,
  SampleKind,
} from "../../domain/experiment/presentation";

import { copyColor } from "../../domain/colors/srgb";

import type { SRGB } from "../../domain/colors/srgb";

import { ColorField } from "../../ui/color-field/color-field";

import type { ColorFieldLabels } from "../../ui/color-field/color-field";

type PaddingSide = "top" | "right" | "bottom" | "left";

type NumericKey =
  | PaddingSide
  | "radius"
  | "sceneWidth"
  | "offsetX"
  | "offsetY"
  | "blur"
  | "spread";

interface NumericDefinition {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

interface NumericField {
  readonly element: HTMLLabelElement;
  readonly labelElement: HTMLSpanElement;
  readonly inputElement: HTMLInputElement;
}

const PADDING_SIDES: readonly PaddingSide[] = [
  "top",
  "right",
  "bottom",
  "left",
];

const GENERAL_KEYS: readonly NumericKey[] = [
  "top",
  "right",
  "bottom",
  "left",
  "radius",
  "sceneWidth",
];

const SHADOW_KEYS: readonly NumericKey[] = [
  "offsetX",
  "offsetY",
  "blur",
  "spread",
];

const NUMERIC_DEFINITIONS: Record<NumericKey, NumericDefinition> = {
  top: { min: 0, max: 128, step: 1 },
  right: { min: 0, max: 128, step: 1 },
  bottom: { min: 0, max: 128, step: 1 },
  left: { min: 0, max: 128, step: 1 },

  radius: { min: 0, max: 256, step: 1 },
  sceneWidth: { min: 160, max: 960, step: 10 },

  offsetX: { min: -64, max: 64, step: 1 },
  offsetY: { min: -64, max: 64, step: 1 },
  blur: { min: 0, max: 128, step: 1 },
  spread: { min: -64, max: 64, step: 1 },
};

export interface GeometryEditorLabels {
  summary: string;
  restoreGeometry: string;
  padding: string;
  linkedPadding: string;

  top: string;
  right: string;
  bottom: string;
  left: string;

  radius: string;
  sceneWidth: string;

  width: string;
  contentWidth: string;
  fillWidth: string;

  shadow: string;
  shadowNote: string;

  offsetX: string;
  offsetY: string;
  blur: string;
  spread: string;

  invalidNumber: string;
  invalidShadowColor: string;
  previousGeometryShown: string;

  shadowColor: ColorFieldLabels;
}

export interface GeometryEditorValue {
  readonly kind: SampleKind;
  readonly geometry: SampleGeometry;
  readonly labels: GeometryEditorLabels;
}

export interface GeometryChangeDetail {
  readonly kind: SampleKind;
  readonly geometry: SampleGeometry;
}

export interface GeometryValidityDetail {
  readonly editor: "geometry";
  readonly kind: SampleKind;
  readonly valid: boolean;
}

let nextGeometryEditorId = 0;

function createNumericField(key: NumericKey, errorId: string): NumericField {
  const definition = NUMERIC_DEFINITIONS[key];

  const element = document.createElement("label");
  element.className = "field";

  const labelElement = document.createElement("span");

  const inputElement = document.createElement("input");
  inputElement.type = "number";

  inputElement.min = String(definition.min);
  inputElement.max = String(definition.max);
  inputElement.step = String(definition.step);

  inputElement.required = true;
  inputElement.dataset.geometryField = key;

  inputElement.setAttribute("aria-describedby", errorId);

  element.append(labelElement, inputElement);

  return {
    element,
    labelElement,
    inputElement,
  };
}

/**
 * Native step controls the spinner, not accepted precision.
 * More precise manually entered values are allowed.
 */
function readNumeric(
  input: HTMLInputElement,
  definition: NumericDefinition,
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

function isPaddingSide(value: string): value is PaddingSide {
  return PADDING_SIDES.includes(value as PaddingSide);
}

function geometryKey(value: SampleGeometry): string {
  return JSON.stringify(value);
}

/**
 * Persistent editor for one sample kind's geometry.
 *
 * The application owns separate geometry values for
 * block, tag and button.
 *
 * This component does not calculate contrast or reset
 * geometry when another type is selected.
 */
export class GeometryEditor extends HTMLElement {
  private initialized = false;
  private disposed = false;

  private listeners: AbortController | null = null;

  private currentKind: SampleKind = "block";
  private acceptedGeometry: SampleGeometry | null = null;
  private labelsValue: GeometryEditorLabels | null = null;

  private validValue = true;
  private lastReportedValidity: string | null = null;

  private readonly detailsElement = document.createElement("details");

  private readonly summaryElement = document.createElement("summary");

  private readonly paddingElement = document.createElement("fieldset");

  private readonly paddingLegendElement = document.createElement("legend");

  private readonly linkedLabelElement = document.createElement("label");

  private readonly linkedInputElement = document.createElement("input");

  private readonly linkedTextElement = document.createElement("span");

  private readonly paddingFieldsElement = document.createElement("div");

  private readonly generalFieldsElement = document.createElement("div");

  private readonly widthLabelElement = document.createElement("label");

  private readonly widthTextElement = document.createElement("span");

  private readonly widthSelectElement = document.createElement("select");

  private readonly contentWidthOption = document.createElement("option");

  private readonly fillWidthOption = document.createElement("option");

  private readonly shadowLabelElement = document.createElement("label");

  private readonly shadowInputElement = document.createElement("input");

  private readonly shadowTextElement = document.createElement("span");

  private readonly shadowControlsElement = document.createElement("div");

  private readonly shadowNumericFieldsElement = document.createElement("div");

  private readonly shadowNoteElement = document.createElement("p");

  private readonly resetButtonElement = document.createElement("button");

  private readonly errorElement = document.createElement("p");

  private readonly fields = new Map<NumericKey, NumericField>();

  private readonly shadowColorField: ColorField;

  private shadowColorDraft: SRGB | null = null;

  private errorCode: "invalid-number" | "invalid-shadow-color" | null = null;

  constructor() {
    super();

    const id = ++nextGeometryEditorId;
    const errorId = `tcl-geometry-error-${id}`;

    for (const key of [...GENERAL_KEYS, ...SHADOW_KEYS]) {
      this.fields.set(key, createNumericField(key, errorId));
    }

    this.errorElement.id = errorId;

    this.shadowColorField = new ColorField({
      allowAlpha: true,

      onChange: (input) => {
        /*
         * Store the accepted paint first.
         * Commit the complete geometry only after the explicit
         * color-field-draft-change notification.
         */
        this.shadowColorDraft = copyColor(input.color);
      },
    });
  }

  set value(value: GeometryEditorValue) {
    this.assertActive();

    assertSampleKind(value.kind);
    assertGeometry(value.geometry);

    const changed =
      this.acceptedGeometry === null ||
      value.kind !== this.currentKind ||
      geometryKey(value.geometry) !== geometryKey(this.acceptedGeometry);

    this.currentKind = value.kind;
    this.labelsValue = structuredClone(value.labels);

    if (changed) {
      this.acceptedGeometry = copyGeometry(value.geometry);
    }

    if (this.isConnected) {
      this.initialize();

      if (changed) {
        this.syncAcceptedGeometry();
      }

      this.updateLabels();
    }
  }

  get valid(): boolean {
    return this.validValue;
  }

  connectedCallback(): void {
    this.assertActive();
    this.initialize();
    this.bindEvents();

    if (this.acceptedGeometry) {
      this.syncAcceptedGeometry();
    }

    this.updateLabels();
  }

  disconnectedCallback(): void {
    this.listeners?.abort();
    this.listeners = null;
  }

  dispose(): void {
    if (this.disposed) return;

    this.listeners?.abort();
    this.shadowColorField.dispose();

    this.remove();
    this.disposed = true;
  }

  private initialize(): void {
    if (this.initialized) return;

    this.classList.add("tcl-geometry-editor");

    this.detailsElement.className = "tcl-geometry-editor__details";

    this.paddingElement.className = "tcl-geometry-editor__group";

    this.paddingFieldsElement.className = "fields";
    this.generalFieldsElement.className = "fields";

    this.linkedLabelElement.className = "check";
    this.linkedInputElement.type = "checkbox";

    this.linkedLabelElement.append(
      this.linkedInputElement,
      this.linkedTextElement,
    );

    for (const side of PADDING_SIDES) {
      this.paddingFieldsElement.append(this.fields.get(side)!.element);
    }

    this.paddingElement.append(
      this.paddingLegendElement,
      this.linkedLabelElement,
      this.paddingFieldsElement,
    );

    this.widthLabelElement.className = "field";

    this.contentWidthOption.value = "content";
    this.fillWidthOption.value = "fill";

    this.widthSelectElement.append(
      this.contentWidthOption,
      this.fillWidthOption,
    );

    this.widthLabelElement.append(
      this.widthTextElement,
      this.widthSelectElement,
    );

    this.generalFieldsElement.append(
      this.fields.get("radius")!.element,
      this.fields.get("sceneWidth")!.element,
      this.widthLabelElement,
    );

    this.shadowLabelElement.className = "check";
    this.shadowInputElement.type = "checkbox";

    this.shadowLabelElement.append(
      this.shadowInputElement,
      this.shadowTextElement,
    );

    this.shadowControlsElement.className =
      "tcl-geometry-editor__shadow-controls";

    this.shadowNumericFieldsElement.className = "fields";

    for (const key of SHADOW_KEYS) {
      this.shadowNumericFieldsElement.append(this.fields.get(key)!.element);
    }

    this.shadowControlsElement.append(
      this.shadowNumericFieldsElement,
      this.shadowColorField.element,
    );

    this.shadowNoteElement.className = "hint";

    this.errorElement.className = "tcl-geometry-editor__error";

    this.errorElement.setAttribute("role", "status");
    this.errorElement.hidden = true;

    this.resetButtonElement.type = "button";
    this.resetButtonElement.className = "button tcl-geometry-editor__reset";

    this.detailsElement.append(
      this.summaryElement,
      this.paddingElement,
      this.generalFieldsElement,
      this.shadowLabelElement,
      this.shadowNoteElement,
      this.shadowControlsElement,
      this.resetButtonElement,
      this.errorElement,
    );

    this.append(this.detailsElement);

    this.initialized = true;
  }

  private bindEvents(): void {
    this.listeners?.abort();
    this.listeners = new AbortController();

    const { signal } = this.listeners;

    this.resetButtonElement.addEventListener(
      "click",
      () => this.resetCurrentGeometry(),
      { signal },
    );

    this.detailsElement.addEventListener(
      "input",
      (event) => {
        const target = event.target;

        /*
         * ColorField owns its native inputs.
         * Its completed validation is handled by the explicit
         * color-field-draft-change event below.
         */
        if (
          target instanceof Node &&
          this.shadowColorField.element.contains(target)
        ) {
          return;
        }

        if (target === this.linkedInputElement) {
          return;
        }

        if (
          target instanceof HTMLInputElement &&
          this.linkedInputElement.checked
        ) {
          const key = target.dataset.geometryField;

          if (key && isPaddingSide(key)) {
            const value = readNumeric(target, NUMERIC_DEFINITIONS[key]);

            if (value !== null) {
              for (const side of PADDING_SIDES) {
                if (side === key) continue;

                this.fields.get(side)!.inputElement.value = target.value;
              }
            }
          }
        }

        this.updateShadowVisibility();
        this.commitDraft();
      },
      { signal },
    );

    this.shadowColorField.element.addEventListener(
      "color-field-draft-change",
      () => {
        this.commitDraft();
      },
      { signal },
    );

    this.widthSelectElement.addEventListener(
      "change",
      () => this.commitDraft(),
      { signal },
    );
  }

  private resetCurrentGeometry(): void {
    const next = defaultGeometry(this.currentKind);

    const changed =
      this.acceptedGeometry === null ||
      geometryKey(next) !== geometryKey(this.acceptedGeometry);

    /*
     * Explicitly replace this group's drafts, even when the
     * accepted configuration already equals the defaults.
     */
    this.acceptedGeometry = copyGeometry(next);

    /*
     * Linking is a local editing preference, not a geometric
     * property. Resetting geometry does not toggle it.
     */
    this.syncAcceptedGeometry();

    if (!changed) return;

    const detail: GeometryChangeDetail = {
      kind: this.currentKind,
      geometry: copyGeometry(next),
    };

    this.dispatchEvent(
      new CustomEvent<GeometryChangeDetail>("geometry-change", {
        bubbles: true,
        detail,
      }),
    );
  }

  private syncAcceptedGeometry(): void {
    const geometry = this.acceptedGeometry;
    if (!geometry) return;

    const values: Record<NumericKey, number> = {
      top: geometry.padding.top,
      right: geometry.padding.right,
      bottom: geometry.padding.bottom,
      left: geometry.padding.left,

      radius: geometry.radius,
      sceneWidth: geometry.sceneWidth,

      offsetX: geometry.shadow.offsetX,
      offsetY: geometry.shadow.offsetY,
      blur: geometry.shadow.blur,
      spread: geometry.shadow.spread,
    };

    for (const [key, field] of this.fields) {
      field.inputElement.value = String(values[key]);
      field.inputElement.removeAttribute("aria-invalid");
    }

    this.widthSelectElement.value = geometry.width;
    this.shadowInputElement.checked = geometry.shadow.enabled;

    this.shadowColorDraft = copyColor(geometry.shadow.color);

    this.shadowColorField.setValue({
      notation: "",
      color: geometry.shadow.color,
    });

    this.errorCode = null;
    this.validValue = true;

    this.updateShadowVisibility();
    this.renderError();
    this.reportValidityState();
  }

  private updateShadowVisibility(): void {
    this.shadowControlsElement.hidden = !this.shadowInputElement.checked;
  }

  private readFields(
    keys: readonly NumericKey[],
  ): Partial<Record<NumericKey, number>> | null {
    const values: Partial<Record<NumericKey, number>> = {};
    let invalid = false;

    for (const key of keys) {
      const field = this.fields.get(key)!;

      const value = readNumeric(field.inputElement, NUMERIC_DEFINITIONS[key]);

      field.inputElement.setAttribute("aria-invalid", String(value === null));

      if (value === null) {
        invalid = true;
      } else {
        values[key] = value;
      }
    }

    return invalid ? null : values;
  }

  private commitDraft(): void {
    const previous = this.acceptedGeometry;
    if (!previous) return;

    const general = this.readFields(GENERAL_KEYS);

    if (!general) {
      this.rejectDraft("invalid-number");
      return;
    }

    const shadowEnabled = this.shadowInputElement.checked;

    let shadow = {
      ...previous.shadow,
      enabled: shadowEnabled,
    };

    if (shadowEnabled) {
      const shadowValues = this.readFields(SHADOW_KEYS);

      if (!shadowValues) {
        this.rejectDraft("invalid-number");
        return;
      }

      if (!this.shadowColorField.valid || this.shadowColorDraft === null) {
        this.rejectDraft("invalid-shadow-color");
        return;
      }

      shadow = {
        enabled: true,

        offsetX: shadowValues.offsetX!,
        offsetY: shadowValues.offsetY!,
        blur: shadowValues.blur!,
        spread: shadowValues.spread!,

        color: copyColor(this.shadowColorDraft),
      };
    }

    const width = this.widthSelectElement.value;

    if (width !== "content" && width !== "fill") {
      this.rejectDraft("invalid-number");
      return;
    }

    const next: SampleGeometry = {
      padding: {
        top: general.top!,
        right: general.right!,
        bottom: general.bottom!,
        left: general.left!,
      },

      radius: general.radius!,
      sceneWidth: general.sceneWidth!,
      width,

      shadow,
    };

    assertGeometry(next);

    const changed = geometryKey(next) !== geometryKey(previous);

    /*
     * Commit before dispatching. An application echo of the
     * same geometry will not reset a focused draft field.
     */
    this.acceptedGeometry = copyGeometry(next);

    this.errorCode = null;
    this.validValue = true;

    this.renderError();
    this.reportValidityState();

    if (!changed) return;

    const detail: GeometryChangeDetail = {
      kind: this.currentKind,
      geometry: copyGeometry(next),
    };

    this.dispatchEvent(
      new CustomEvent<GeometryChangeDetail>("geometry-change", {
        bubbles: true,
        detail,
      }),
    );
  }

  private rejectDraft(code: NonNullable<GeometryEditor["errorCode"]>): void {
    this.errorCode = code;
    this.validValue = false;

    this.renderError();
    this.reportValidityState();
  }

  private reportValidityState(): void {
    const key = `${this.currentKind}:${this.validValue}`;

    if (key === this.lastReportedValidity) return;

    this.lastReportedValidity = key;

    const detail: GeometryValidityDetail = {
      editor: "geometry",
      kind: this.currentKind,
      valid: this.validValue,
    };

    this.dispatchEvent(
      new CustomEvent<GeometryValidityDetail>("editor-validity-change", {
        bubbles: true,
        detail,
      }),
    );
  }

  private updateLabels(): void {
    const labels = this.labelsValue;
    if (!labels) return;

    this.summaryElement.textContent = labels.summary;
    this.resetButtonElement.textContent = labels.restoreGeometry;
    this.paddingLegendElement.textContent = labels.padding;
    this.linkedTextElement.textContent = labels.linkedPadding;

    for (const [key, field] of this.fields) {
      field.labelElement.textContent = labels[key];
    }

    this.widthTextElement.textContent = labels.width;
    this.contentWidthOption.textContent = labels.contentWidth;
    this.fillWidthOption.textContent = labels.fillWidth;

    this.shadowTextElement.textContent = labels.shadow;
    this.shadowNoteElement.textContent = labels.shadowNote;

    this.shadowColorField.setLabels(labels.shadowColor);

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
      this.errorCode === "invalid-shadow-color"
        ? labels.invalidShadowColor
        : labels.invalidNumber;

    this.errorElement.textContent = `${reason} ${labels.previousGeometryShown}`;

    this.errorElement.hidden = false;
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Geometry editor has been disposed");
    }
  }
}
