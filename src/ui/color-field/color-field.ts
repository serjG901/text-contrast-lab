import "./color-field.css";

import { copyColor, parseHex, srgb, toCSS } from "../../domain/colors/srgb";

import type { ColorInput } from "../../domain/colors/srgb";

export interface ColorFieldLabels {
  title: string;
  picker: string;
  hex: string;
  coordinates: string;
  alpha: string;

  invalidHex: string;
  invalidChannel: string;
  invalidAlpha: string;
  opaqueRequired: string;

  pickerHint: string;
  serialized: string;
}

export interface ColorFieldOptions {
  readonly allowAlpha: boolean;

  /**
   * Accepted numerical changes only.
   *
   * Called before color-field-draft-change is dispatched.
   * Invalid input never reaches this callback.
   */
  readonly onChange: (value: ColorInput) => void;
}

export interface ColorFieldDraftDetail {
  readonly valid: boolean;
  readonly changed: boolean;
}

type DraftError =
  | "invalidHex"
  | "invalidChannel"
  | "invalidAlpha"
  | "opaqueRequired";

type EditSource = "picker" | "hex" | "coordinates" | "alpha";

interface CheckedDraft {
  readonly input: ColorInput;
  readonly hasExplicitHexAlpha: boolean;
}

let nextColorFieldId = 0;

function createLabel(
  textElement: HTMLElement,
  inputElement: HTMLElement,
): HTMLLabelElement {
  const labelElement = document.createElement("label");
  labelElement.className = "field";

  labelElement.append(textElement, inputElement);

  return labelElement;
}

function pickerHex(channels: readonly [number, number, number]): string {
  return (
    "#" +
    channels
      .map((channel) =>
        Math.round(channel * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

function readBounded(
  inputElement: HTMLInputElement,
  min: number,
  max: number,
): number | null {
  if (inputElement.value.trim() === "" || inputElement.validity.badInput) {
    return null;
  }

  const value = inputElement.valueAsNumber;

  return Number.isFinite(value) && value >= min && value <= max ? value : null;
}

function sameInputColor(first: ColorInput, second: ColorInput): boolean {
  return (
    first.color.alpha === second.color.alpha &&
    first.color.channels.every(
      (channel, index) => channel === second.color.channels[index],
    )
  );
}

/**
 * Persistent sRGB editor.
 *
 * Draft inputs and accepted color are separate.
 * No composition, contrast calculation or CSS model execution.
 */
export class ColorField {
  readonly element = document.createElement("fieldset");

  private readonly legendElement = document.createElement("legend");

  private readonly pickerElement = document.createElement("input");

  private readonly pickerTextElement = document.createElement("span");

  private readonly hexElement = document.createElement("input");

  private readonly hexTextElement = document.createElement("span");

  private readonly coordinatesElement = document.createElement("div");

  private readonly coordinatesTitleElement = document.createElement("p");

  private readonly channelElements = [
    document.createElement("input"),
    document.createElement("input"),
    document.createElement("input"),
  ] as const;

  private readonly alphaElement = document.createElement("input");

  private readonly alphaTextElement = document.createElement("span");

  private readonly alphaLabelElement: HTMLLabelElement;

  private readonly pickerHintElement = document.createElement("p");

  private readonly errorElement = document.createElement("p");

  private readonly serializedLabelElement = document.createElement("span");

  private readonly serializedElement = document.createElement("code");

  private readonly events = new AbortController();

  private acceptedInput: ColorInput | null = null;
  private labelsValue: ColorFieldLabels | null = null;

  /**
   * Tracks which representation currently determines RGB.
   *
   * A rounded HEX shown for precise coordinates must not
   * become the numerical source without an actual HEX edit.
   */
  private rgbSource: "coordinates" | "hex" = "coordinates";

  private validValue = false;
  private errorCode: DraftError | null = null;
  private disposed = false;

  constructor(private readonly options: ColorFieldOptions) {
    const id = ++nextColorFieldId;
    const errorId = `tcl-color-error-${id}`;
    const hintId = `tcl-color-picker-hint-${id}`;

    this.element.className = "tcl-color-field";

    const fieldsElement = document.createElement("div");
    fieldsElement.className = "fields";

    this.pickerElement.type = "color";
    this.pickerElement.setAttribute("aria-describedby", hintId);

    this.hexElement.type = "text";
    this.hexElement.autocomplete = "off";
    this.hexElement.spellcheck = false;
    this.hexElement.setAttribute("translate", "no");
    this.hexElement.setAttribute("aria-describedby", errorId);

    fieldsElement.append(
      createLabel(this.pickerTextElement, this.pickerElement),
      createLabel(this.hexTextElement, this.hexElement),
    );

    this.coordinatesTitleElement.className =
      "tcl-color-field__coordinates-title";

    this.coordinatesElement.className = "fields";

    this.channelElements.forEach((inputElement, index) => {
      inputElement.type = "number";
      inputElement.min = "0";
      inputElement.max = "1";
      inputElement.step = "0.01";
      inputElement.required = true;

      inputElement.setAttribute("aria-describedby", errorId);

      const nameElement = document.createElement("span");
      nameElement.textContent = "RGB"[index];
      nameElement.setAttribute("translate", "no");

      this.coordinatesElement.append(createLabel(nameElement, inputElement));
    });

    this.alphaElement.type = "number";
    this.alphaElement.min = "0";
    this.alphaElement.max = "100";
    this.alphaElement.step = "10";
    this.alphaElement.required = true;

    this.alphaElement.setAttribute("aria-describedby", errorId);

    this.alphaLabelElement = createLabel(
      this.alphaTextElement,
      this.alphaElement,
    );

    this.alphaLabelElement.hidden = !options.allowAlpha;

    this.coordinatesElement.append(this.alphaLabelElement);

    this.pickerHintElement.id = hintId;
    this.pickerHintElement.className = "hint";

    this.errorElement.id = errorId;
    this.errorElement.className = "tcl-color-field__error";
    this.errorElement.setAttribute("role", "status");
    this.errorElement.hidden = true;

    const serializedLineElement = document.createElement("p");

    serializedLineElement.className = "tcl-color-field__serialized";

    this.serializedElement.setAttribute("translate", "no");

    serializedLineElement.append(
      this.serializedLabelElement,
      document.createTextNode(" "),
      this.serializedElement,
    );

    this.element.append(
      this.legendElement,
      fieldsElement,
      this.pickerHintElement,
      this.coordinatesTitleElement,
      this.coordinatesElement,
      this.errorElement,
      serializedLineElement,
    );

    this.bindEvents();
  }

  /**
   * Explicit replacement of accepted value and local draft.
   *
   * Use for loading another configuration or resetting a field.
   * Do not call with unchanged values after every keystroke.
   *
   * Does not emit a user-change event.
   */
  setValue(input: ColorInput): void {
    this.assertActive();

    const color = copyColor(input.color);

    if (!this.options.allowAlpha && color.alpha !== 1) {
      throw new Error("opaque-required");
    }

    this.acceptedInput = {
      notation: input.notation,
      color,
    };

    this.rgbSource = "coordinates";
    this.validValue = true;
    this.errorCode = null;

    this.replaceDraftFields();
    this.renderError();
  }

  setLabels(labels: ColorFieldLabels): void {
    this.assertActive();

    this.labelsValue = { ...labels };

    this.legendElement.textContent = labels.title;
    this.pickerTextElement.textContent = labels.picker;
    this.hexTextElement.textContent = labels.hex;

    this.coordinatesTitleElement.textContent = labels.coordinates;

    this.alphaTextElement.textContent = labels.alpha;

    this.pickerHintElement.textContent = labels.pickerHint;
    this.serializedLabelElement.textContent = labels.serialized;

    this.renderError();
  }

  get valid(): boolean {
    return this.validValue;
  }

  dispose(): void {
    if (this.disposed) return;

    this.events.abort();
    this.element.remove();

    this.acceptedInput = null;
    this.disposed = true;
  }

  private bindEvents(): void {
    const { signal } = this.events;

    this.pickerElement.addEventListener(
      "input",
      () => this.handleInput("picker"),
      { signal },
    );

    this.hexElement.addEventListener("input", () => this.handleInput("hex"), {
      signal,
    });

    for (const inputElement of this.channelElements) {
      inputElement.addEventListener(
        "input",
        () => this.handleInput("coordinates"),
        { signal },
      );
    }

    this.alphaElement.addEventListener(
      "input",
      () => this.handleInput("alpha"),
      { signal },
    );
  }

  private handleInput(source: EditSource): void {
    if (!this.acceptedInput) return;

    /*
     * Changing an RGB representation explicitly selects it
     * as the source. Editing alpha does not select the rounded
     * picker/HEX representation.
     */
    if (source === "hex") {
      this.rgbSource = "hex";
    } else if (source === "coordinates" || source === "picker") {
      this.rgbSource = "coordinates";
    }

    if (source === "picker") {
      const selected = parseHex(this.pickerElement.value);

      this.channelElements.forEach((inputElement, index) => {
        inputElement.value = String(selected.color.channels[index]);
      });
    }

    /*
     * A valid explicit HEX edit updates the coordinate fields.
     * Invalid alpha is retained unless the HEX explicitly
     * provides its own replacement alpha.
     */
    if (source === "hex") {
      this.synchronizeFromHex();
    }

    const checked = this.checkDraft();

    let changed = false;

    if (checked) {
      changed = !sameInputColor(this.acceptedInput, checked.input);

      this.acceptedInput = {
        notation: checked.input.notation,
        color: copyColor(checked.input.color),
      };

      this.validValue = true;
      this.errorCode = null;

      this.synchronizeAcceptedDisplay(source);
      this.renderError();

      if (changed) {
        this.options.onChange({
          notation: this.acceptedInput.notation,
          color: copyColor(this.acceptedInput.color),
        });
      }
    } else {
      this.validValue = false;
      this.renderError();
    }

    /*
     * One explicit notification after draft processing.
     * Parents must not infer validity from native input bubbling.
     */
    const detail: ColorFieldDraftDetail = {
      valid: this.validValue,
      changed,
    };

    this.element.dispatchEvent(
      new CustomEvent<ColorFieldDraftDetail>("color-field-draft-change", {
        bubbles: true,
        detail,
      }),
    );
  }

  private synchronizeFromHex(): void {
    try {
      const parsed = parseHex(this.hexElement.value);

      const digits = this.hexElement.value.trim().replace(/^#/, "");

      const hasAlpha = digits.length === 4 || digits.length === 8;

      if (!this.options.allowAlpha && parsed.color.alpha !== 1) {
        return;
      }

      this.channelElements.forEach((inputElement, index) => {
        inputElement.value = String(parsed.color.channels[index]);
      });

      if (hasAlpha && this.options.allowAlpha) {
        this.alphaElement.value = String(parsed.color.alpha * 100);
      }
    } catch {
      /*
       * Keep invalid HEX intact.
       * checkDraft() will report it.
       */
    }
  }

  private checkDraft(): CheckedDraft | null {
    this.clearInvalidAttributes();

    let parsedHex: ColorInput | null = null;
    let hasExplicitHexAlpha = false;

    if (this.rgbSource === "hex") {
      try {
        parsedHex = parseHex(this.hexElement.value);

        const digits = this.hexElement.value.trim().replace(/^#/, "");

        hasExplicitHexAlpha = digits.length === 4 || digits.length === 8;
      } catch {
        this.hexElement.setAttribute("aria-invalid", "true");
        this.errorCode = "invalidHex";
        return null;
      }

      if (!this.options.allowAlpha && parsedHex.color.alpha !== 1) {
        this.hexElement.setAttribute("aria-invalid", "true");
        this.errorCode = "opaqueRequired";
        return null;
      }
    }

    const channels = this.channelElements.map((inputElement) =>
      readBounded(inputElement, 0, 1),
    );

    const invalidChannels = this.channelElements.filter(
      (_, index) => channels[index] === null,
    );

    if (invalidChannels.length > 0) {
      for (const inputElement of invalidChannels) {
        inputElement.setAttribute("aria-invalid", "true");
      }

      this.errorCode = "invalidChannel";
      return null;
    }

    const alphaPercent = this.options.allowAlpha
      ? readBounded(this.alphaElement, 0, 100)
      : 100;

    if (alphaPercent === null) {
      this.alphaElement.setAttribute("aria-invalid", "true");
      this.errorCode = "invalidAlpha";
      return null;
    }

    const color = srgb(
      channels as [number, number, number],
      alphaPercent / 100,
    );

    /*
     * Keep actual user HEX notation when it directly describes
     * the accepted RGBA color. Otherwise use generated notation.
     */
    const notation =
      parsedHex && (hasExplicitHexAlpha || color.alpha === 1)
        ? this.hexElement.value
        : toCSS(color);

    return {
      input: {
        notation,
        color,
      },
      hasExplicitHexAlpha,
    };
  }

  private replaceDraftFields(): void {
    const current = this.acceptedInput;
    if (!current) return;

    const hex = pickerHex(current.color.channels);

    this.pickerElement.value = hex;
    this.hexElement.value = hex;

    this.channelElements.forEach((inputElement, index) => {
      inputElement.value = String(current.color.channels[index]);
    });

    this.alphaElement.value = String(current.color.alpha * 100);

    this.serializedElement.textContent = toCSS(current.color);

    this.clearInvalidAttributes();
  }

  private synchronizeAcceptedDisplay(source: EditSource): void {
    const current = this.acceptedInput;
    if (!current) return;

    const hex = pickerHex(current.color.channels);

    this.pickerElement.value = hex;

    /*
     * A coordinate or picker edit supersedes the HEX draft.
     * An alpha edit preserves HEX only while HEX remains
     * the active RGB representation.
     */
    if (source !== "hex" && !(source === "alpha" && this.rgbSource === "hex")) {
      this.hexElement.value = hex;
    }

    this.serializedElement.textContent = toCSS(current.color);
  }

  private clearInvalidAttributes(): void {
    for (const inputElement of [
      this.hexElement,
      ...this.channelElements,
      this.alphaElement,
    ]) {
      inputElement.removeAttribute("aria-invalid");
    }
  }

  private renderError(): void {
    const message =
      this.errorCode && this.labelsValue
        ? this.labelsValue[this.errorCode]
        : "";

    this.errorElement.textContent = message;
    this.errorElement.hidden = message === "";
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Color field has been disposed");
    }
  }
}
