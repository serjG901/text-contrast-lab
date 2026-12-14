import { opaque, requireOpaque } from "../../domain/colors/srgb";

import type { ColorInput, OpaqueSRGB } from "../../domain/colors/srgb";

import { resolveScene } from "../../domain/scene/scene";

import type {
  Scene,
  StateBackground,
  TextPolicy,
} from "../../domain/scene/scene";

import { ColorField } from "../../ui/color-field/color-field";

import type { ColorFieldLabels } from "../../ui/color-field/color-field";

import {
  defaultBackground,
  defaultStateSettings,
  defaultTextPolicy,
} from "../../domain/scene/defaults";

export type BackdropMode = "system" | "black" | "white" | "gray" | "custom";

type StateName = "hover" | "active";
type StateMode = StateBackground["kind"];

export interface SceneEditorLabels {
  backgroundSummary: string;
  backdrop: string;

  system: string;
  black: string;
  white: string;
  gray: string;
  custom: string;

  systemNote: string;

  states: string;
  hover: string;
  active: string;

  stateMode: string;
  useDefault: string;
  mix: string;
  ownColor: string;

  darker: string;
  lighter: string;
  mixHint: string;

  textPolicy: string;
  preserveDefault: string;
  recalculate: string;
  policyHint: string;
  resetBackground: string;
  resetBackdrop: string;
  resetStates: string;

  backgroundField: ColorFieldLabels;
  backdropField: ColorFieldLabels;
  hoverField: ColorFieldLabels;
  activeField: ColorFieldLabels;
}

export interface SceneEditorValue {
  readonly scene: Scene;

  /**
   * Editor preference, not a hidden input to the scene math.
   * scene.backdrop always contains a concrete color.
   */
  readonly backdropMode: BackdropMode;

  readonly systemBackdrop: OpaqueSRGB;
  readonly textPolicy: TextPolicy;

  readonly labels: SceneEditorLabels;
}

export interface SceneChangeDetail {
  readonly scene: Scene;
  readonly backdropMode: BackdropMode;
  readonly textPolicy: TextPolicy;
}

interface StateEditor {
  readonly root: HTMLFieldSetElement;
  readonly legend: HTMLLegendElement;

  readonly modeLabel: HTMLSpanElement;
  readonly mode: HTMLSelectElement;
  readonly options: Record<StateMode, HTMLOptionElement>;

  readonly mixArea: HTMLDivElement;
  readonly darker: HTMLSpanElement;
  readonly lighter: HTMLSpanElement;
  readonly range: HTMLInputElement;
  readonly amount: HTMLOutputElement;
  readonly hint: HTMLParagraphElement;

  readonly colorField: ColorField;

  savedAmount: number;
  savedColor: ColorInput;
}

function option(value: string): HTMLOptionElement {
  const element = document.createElement("option");
  element.value = value;
  return element;
}

function colorInput(color: OpaqueSRGB): ColorInput {
  return {
    notation: "",
    color: requireOpaque(color),
  };
}

function sameColorInput(first: ColorInput, second: ColorInput): boolean {
  return (
    first.color.alpha === second.color.alpha &&
    first.color.channels.every(
      (channel, index) => channel === second.color.channels[index],
    )
  );
}

export class SceneEditor extends HTMLElement {
  private initialized = false;
  private disposed = false;

  private listeners: AbortController | null = null;

  private currentValue: SceneEditorValue | null = null;

  private scene: Scene | null = null;
  private backdropMode: BackdropMode = "system";
  private policy: TextPolicy = "preserve-default";
  private validValue = false;
  private lastReportedValidity: boolean | null = null;

  private savedCustomBackdrop: OpaqueSRGB = opaque([1, 1, 1]);

  private backgroundField: ColorField | null = null;
  private backdropField: ColorField | null = null;

  private readonly backgroundDetailsElement = document.createElement("details");

  private readonly backgroundSummaryElement = document.createElement("summary");

  private readonly backdropLabelElement = document.createElement("label");

  private readonly backdropTextElement = document.createElement("span");

  private readonly backdropSelectElement = document.createElement("select");

  private readonly backdropOptions = {
    system: option("system"),
    black: option("black"),
    white: option("white"),
    gray: option("gray"),
    custom: option("custom"),
  };

  private readonly systemNoteElement = document.createElement("p");

  private readonly statesDetailsElement = document.createElement("details");

  private readonly statesSummaryElement = document.createElement("summary");

  private readonly policyLabelElement = document.createElement("label");

  private readonly policyTextElement = document.createElement("span");

  private readonly policySelectElement = document.createElement("select");

  private readonly preserveOption = option("preserve-default");

  private readonly recalculateOption = option("recalculate");

  private readonly policyHintElement = document.createElement("p");

  private readonly stateEditors = new Map<StateName, StateEditor>();

  private readonly resetBackgroundButtonElement =
    document.createElement("button");

  private readonly resetBackdropButtonElement =
    document.createElement("button");

  private readonly resetStatesButtonElement = document.createElement("button");

  set value(value: SceneEditorValue) {
    this.assertActive();

    /*
     * Accept only a valid concrete scene.
     * No browser preference is resolved inside resolveScene().
     */
    resolveScene(value.scene);
    requireOpaque(value.systemBackdrop);

    const previous = this.scene;

    this.currentValue = structuredClone(value);
    this.scene = structuredClone(value.scene);

    this.backdropMode = value.backdropMode;
    this.policy = value.textPolicy;

    if (value.backdropMode === "custom") {
      this.savedCustomBackdrop = requireOpaque(value.scene.backdrop);
    }

    if (this.isConnected) {
      this.initialize();
      this.syncAcceptedValue(previous);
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

    if (this.currentValue && this.scene) {
      this.syncAcceptedValue(null);
      this.updateLabels();
    }
  }

  disconnectedCallback(): void {
    this.listeners?.abort();
    this.listeners = null;
  }

  /**
   * Explicitly replace the complete color scenario and its drafts.
   *
   * Used when taking an applied palette row for the single sample.
   * Does not affect text, geometry, models or font resources.
   *
   * Ordinary application rendering must keep using the value setter,
   * which preserves unchanged local drafts.
   *
   * Does not emit scene-change: the application owns the accepted
   * configuration update.
   */
  replaceColorScenario(value: SceneEditorValue): void {
    this.assertActive();

    /*
     * The normal setter validates and captures the accepted data.
     * Force a complete color-draft replacement afterwards, even if
     * some accepted coordinates have not changed.
     */
    this.value = value;

    if (this.isConnected) {
      this.initialize();
      this.syncAcceptedValue(null);
      this.updateLabels();
    }
  }

  /**
   * Optional explicit teardown by the application owner.
   * Disconnecting alone keeps local drafts for reconnection.
   */
  dispose(): void {
    if (this.disposed) return;

    this.listeners?.abort();

    this.backgroundField?.dispose();
    this.backdropField?.dispose();

    for (const editor of this.stateEditors.values()) {
      editor.colorField.dispose();
    }

    this.stateEditors.clear();
    this.remove();

    this.disposed = true;
  }

  private initialize(): void {
    if (this.initialized) return;

    this.classList.add("tcl-scene-editor");

    this.backgroundField = new ColorField({
      allowAlpha: true,

      onChange: (input) => {
        if (!this.scene) return;

        this.scene = {
          ...this.scene,
          background: input,
        };

        /*
         * The explicit draft event will commit or reject
         * the complete scene after ColorField validation.
         */
      },
    });

    this.backdropField = new ColorField({
      allowAlpha: false,

      onChange: (input) => {
        if (!this.scene) return;

        const backdrop = requireOpaque(input.color);

        this.savedCustomBackdrop = backdrop;

        this.scene = {
          ...this.scene,
          backdrop,
        };

        /*
         * Wait for color-field-draft-change before committing.
         */
      },
    });

    this.backdropLabelElement.className = "field";

    this.backdropSelectElement.append(...Object.values(this.backdropOptions));

    this.backdropLabelElement.append(
      this.backdropTextElement,
      this.backdropSelectElement,
    );

    this.systemNoteElement.className = "hint";

    const backdropArea = document.createElement("div");
    backdropArea.className = "tcl-scene-editor__backdrop";

    backdropArea.append(
      this.backdropLabelElement,
      this.systemNoteElement,
      this.backdropField.element,
    );

    this.statesDetailsElement.className = "tcl-scene-editor__states";

    this.statesDetailsElement.append(this.statesSummaryElement);

    for (const state of ["hover", "active"] as const) {
      const editor = this.createStateEditor(state);

      this.stateEditors.set(state, editor);
      this.statesDetailsElement.append(editor.root);
    }

    this.policyLabelElement.className = "field";

    this.policySelectElement.append(
      this.preserveOption,
      this.recalculateOption,
    );

    this.policyLabelElement.append(
      this.policyTextElement,
      this.policySelectElement,
    );

    this.policyHintElement.className = "hint";

    this.statesDetailsElement.append(
      this.policyLabelElement,
      this.policyHintElement,
    );

    for (const button of [
      this.resetBackgroundButtonElement,
      this.resetBackdropButtonElement,
      this.resetStatesButtonElement,
    ]) {
      button.type = "button";
      button.className = "button tcl-scene-editor__reset";
    }

    this.backgroundDetailsElement.className = "tcl-scene-editor__background";

    this.backgroundDetailsElement.open = true;

    this.backgroundDetailsElement.append(
      this.backgroundSummaryElement,
      this.backgroundField.element,
      this.resetBackgroundButtonElement,
    );

    backdropArea.append(this.resetBackdropButtonElement);

    this.statesDetailsElement.append(this.resetStatesButtonElement);

    /*
     * Both inputs of the two-layer scene belong to one disclosure.
     * They retain separate labels and reset actions.
     */
    this.backgroundDetailsElement.append(backdropArea);

    this.append(this.backgroundDetailsElement, this.statesDetailsElement);

    this.initialized = true;
  }

  private createStateEditor(state: StateName): StateEditor {
    const root = document.createElement("fieldset");
    root.className = "tcl-scene-editor__state";

    const legend = document.createElement("legend");

    const modeRoot = document.createElement("label");
    modeRoot.className = "field";

    const modeLabel = document.createElement("span");
    const mode = document.createElement("select");

    const options = {
      default: option("default"),
      shade: option("shade"),
      color: option("color"),
    };

    mode.append(...Object.values(options));
    modeRoot.append(modeLabel, mode);

    const mixArea = document.createElement("div");
    mixArea.className = "tcl-scene-editor__mix";

    const rangeLabel = document.createElement("label");
    rangeLabel.className = "tcl-scene-editor__range-label";

    const darker = document.createElement("span");
    const lighter = document.createElement("span");

    const range = document.createElement("input");
    range.type = "range";
    range.min = "-50";
    range.max = "50";
    range.step = "10";

    const amount = document.createElement("output");
    amount.className = "tcl-scene-editor__amount";

    rangeLabel.append(darker, range, lighter);

    const hint = document.createElement("p");
    hint.className = "hint";

    mixArea.append(rangeLabel, amount, hint);

    const colorField = new ColorField({
      allowAlpha: true,

      onChange: (input) => {
        const editor = this.stateEditors.get(state);
        if (!editor || !this.scene) return;

        editor.savedColor = structuredClone(input);

        this.scene = {
          ...this.scene,

          states: {
            ...this.scene.states,

            [state]: {
              kind: "color",
              input: structuredClone(input),
            },
          },
        };

        /*
         * The explicit draft event will validate and commit
         * the complete scene.
         */
      },
    });

    root.append(legend, modeRoot, mixArea, colorField.element);

    return {
      root,
      legend,

      modeLabel,
      mode,
      options,

      mixArea,
      darker,
      lighter,
      range,
      amount,
      hint,

      colorField,

      savedAmount: state === "hover" ? -0.1 : -0.2,

      savedColor: {
        notation: "#2080df",
        color: opaque([32 / 255, 128 / 255, 223 / 255]),
      },
    };
  }

  private bindEvents(): void {
    this.listeners?.abort();
    this.listeners = new AbortController();

    const { signal } = this.listeners;

    this.resetBackgroundButtonElement.addEventListener(
      "click",
      () => this.resetBackground(),
      { signal },
    );

    this.resetBackdropButtonElement.addEventListener(
      "click",
      () => this.resetBackdrop(),
      { signal },
    );

    this.resetStatesButtonElement.addEventListener(
      "click",
      () => this.resetStates(),
      { signal },
    );

    /*
     * ColorField callbacks update accepted local colors.
     * This event arrives after full draft validation.
     *
     * It is also emitted when numerical color did not change,
     * for example after correcting an invalid representation.
     */
    this.addEventListener("color-field-draft-change", () => this.emitChange(), {
      signal,
    });

    this.backdropSelectElement.addEventListener(
      "change",
      () => this.changeBackdropMode(),
      { signal },
    );

    this.policySelectElement.addEventListener(
      "change",
      () => {
        this.policy =
          this.policySelectElement.value === "recalculate"
            ? "recalculate"
            : "preserve-default";

        this.emitChange();
      },
      { signal },
    );

    for (const [state, editor] of this.stateEditors) {
      editor.mode.addEventListener(
        "change",
        () => {
          const mode = editor.mode.value as StateMode;

          const setting: StateBackground =
            mode === "shade"
              ? {
                  kind: "shade",
                  amount: editor.savedAmount,
                }
              : mode === "color"
                ? {
                    kind: "color",
                    input: editor.savedColor,
                  }
                : { kind: "default" };

          this.setStateBackground(state, setting);
          this.updateStateVisibility(editor);
        },
        { signal },
      );

      editor.range.addEventListener(
        "input",
        () => {
          editor.savedAmount = editor.range.valueAsNumber / 100;

          this.updateAmount(editor);

          this.setStateBackground(state, {
            kind: "shade",
            amount: editor.savedAmount,
          });
        },
        { signal },
      );
    }
  }

  private changeBackdropMode(): void {
    if (!this.scene || !this.currentValue) return;

    this.backdropMode = this.backdropSelectElement.value as BackdropMode;

    const presets: Record<Exclude<BackdropMode, "custom">, OpaqueSRGB> = {
      system: this.currentValue.systemBackdrop,
      black: opaque([0, 0, 0]),
      white: opaque([1, 1, 1]),
      gray: opaque([128 / 255, 128 / 255, 128 / 255]),
    };

    const backdrop =
      this.backdropMode === "custom"
        ? this.savedCustomBackdrop
        : presets[this.backdropMode];

    this.scene = {
      ...this.scene,
      backdrop: requireOpaque(backdrop),
    };

    this.backdropField!.setValue(colorInput(backdrop));
    this.updateBackdropVisibility();

    this.emitChange();
  }

  private setStateBackground(state: StateName, setting: StateBackground): void {
    if (!this.scene) return;

    this.scene = {
      ...this.scene,

      states: {
        ...this.scene.states,
        [state]: setting,
      },
    };

    this.emitChange();
  }

  private resetBackground(): void {
    if (!this.scene || !this.backgroundField) return;

    const background = defaultBackground();

    this.scene = {
      ...this.scene,
      background,
    };

    /*
     * Explicitly replace only this color field's draft.
     * State colors, backdrop and their drafts remain untouched.
     */
    this.backgroundField.setValue(background);

    this.publishScopedReset();
  }

  private resetBackdrop(): void {
    if (!this.scene || !this.currentValue || !this.backdropField) {
      return;
    }

    const backdrop = requireOpaque(this.currentValue.systemBackdrop);

    this.backdropMode = "system";

    this.scene = {
      ...this.scene,
      backdrop,
    };

    /*
     * Replace the backdrop draft even if the accepted
     * backdrop already has the same numerical color.
     */
    this.backdropField.setValue(colorInput(backdrop));

    this.backdropSelectElement.value = "system";
    this.updateBackdropVisibility();

    this.publishScopedReset();
  }

  private resetStates(): void {
    if (!this.scene) return;

    const states = defaultStateSettings();

    this.policy = defaultTextPolicy();

    this.scene = {
      ...this.scene,
      states,
    };

    this.policySelectElement.value = this.policy;

    for (const state of ["hover", "active"] as const) {
      const editor = this.stateEditors.get(state);
      if (!editor) continue;

      const setting = states[state];

      editor.mode.value = setting.kind;

      /*
       * Reset both active controls and inactive remembered drafts
       * inside the states group.
       */
      editor.savedAmount = setting.kind === "shade" ? setting.amount : 0;

      editor.range.value = String(editor.savedAmount * 100);

      editor.savedColor = defaultBackground();
      editor.colorField.setValue(editor.savedColor);

      this.updateAmount(editor);
      this.updateStateVisibility(editor);
    }

    this.publishScopedReset();
  }

  /**
   * A deliberate group reset may update accepted scene data
   * while another group still has an invalid draft.
   *
   * Do not call syncAcceptedValue() here: that could replace
   * neighbouring drafts.
   *
   * Overall validity is reported separately and remains false
   * while another active field is invalid.
   */
  private publishScopedReset(): void {
    if (!this.scene) return;

    resolveScene(this.scene);

    const detail: SceneChangeDetail = {
      scene: structuredClone(this.scene),
      backdropMode: this.backdropMode,
      textPolicy: this.policy,
    };

    this.dispatchEvent(
      new CustomEvent<SceneChangeDetail>("scene-change", {
        bubbles: true,
        detail,
      }),
    );

    this.reportValidityState();
  }

  private emitChange(): void {
    if (!this.scene) return;

    /*
     * One active invalid field blocks committing the complete scene.
     * Other accepted local edits remain available in the editor.
     */
    if (!this.activeFieldsValid()) {
      this.reportValidityState();
      return;
    }

    resolveScene(this.scene);

    const detail: SceneChangeDetail = {
      scene: structuredClone(this.scene),
      backdropMode: this.backdropMode,
      textPolicy: this.policy,
    };

    this.dispatchEvent(
      new CustomEvent<SceneChangeDetail>("scene-change", {
        bubbles: true,
        detail,
      }),
    );

    this.reportValidityState();
  }

  private activeFieldsValid(): boolean {
    if (!this.scene || !this.backgroundField || !this.backdropField) {
      return false;
    }

    if (!this.backgroundField.valid) {
      return false;
    }

    if (this.backdropMode === "custom" && !this.backdropField.valid) {
      return false;
    }

    for (const state of ["hover", "active"] as const) {
      const editor = this.stateEditors.get(state);

      if (
        this.scene.states[state].kind === "color" &&
        !editor?.colorField.valid
      ) {
        return false;
      }
    }

    return true;
  }

  private reportValidityState(): void {
    this.validValue = this.activeFieldsValid();

    if (this.lastReportedValidity === this.validValue) {
      return;
    }

    this.lastReportedValidity = this.validValue;

    this.dispatchEvent(
      new CustomEvent("editor-validity-change", {
        bubbles: true,
        detail: {
          editor: "scene",
          valid: this.validValue,
        },
      }),
    );
  }

  private syncAcceptedValue(previous: Scene | null): void {
    if (!this.scene) return;

    /*
     * Do not echo an unchanged accepted color into its editor:
     * that would overwrite an unfinished local draft.
     */
    if (
      previous === null ||
      !sameColorInput(previous.background, this.scene.background)
    ) {
      this.backgroundField!.setValue(this.scene.background);
    }

    const previousBackdrop = previous ? colorInput(previous.backdrop) : null;

    const nextBackdrop = colorInput(this.scene.backdrop);

    if (
      previousBackdrop === null ||
      !sameColorInput(previousBackdrop, nextBackdrop)
    ) {
      this.backdropField!.setValue(nextBackdrop);
    }

    this.backdropSelectElement.value = this.backdropMode;
    this.policySelectElement.value = this.policy;

    for (const state of ["hover", "active"] as const) {
      const editor = this.stateEditors.get(state)!;
      const setting = this.scene.states[state];
      const previousSetting = previous?.states[state];

      editor.mode.value = setting.kind;

      if (setting.kind === "shade") {
        editor.savedAmount = setting.amount;
        editor.range.value = String(setting.amount * 100);
      }

      if (setting.kind === "color") {
        editor.savedColor = structuredClone(setting.input);

        if (
          previousSetting?.kind !== "color" ||
          !sameColorInput(previousSetting.input, setting.input)
        ) {
          editor.colorField.setValue(setting.input);
        }
      } else if (previous === null) {
        editor.colorField.setValue(editor.savedColor);
      }

      this.updateAmount(editor);
      this.updateStateVisibility(editor);
    }

    this.updateBackdropVisibility();
    this.reportValidityState();
  }

  private updateBackdropVisibility(): void {
    this.backdropField!.element.hidden = this.backdropMode !== "custom";

    this.systemNoteElement.hidden = this.backdropMode !== "system";
  }

  private updateStateVisibility(editor: StateEditor): void {
    editor.mixArea.hidden = editor.mode.value !== "shade";

    editor.colorField.element.hidden = editor.mode.value !== "color";
  }

  private updateAmount(editor: StateEditor): void {
    const percent = editor.savedAmount * 100;
    const display = `${percent > 0 ? "+" : ""}${percent}%`;

    editor.amount.textContent = display;
    editor.range.setAttribute("aria-valuetext", display);
  }

  private updateLabels(): void {
    const labels = this.currentValue?.labels;
    if (!labels) return;

    this.backgroundSummaryElement.textContent = labels.backgroundSummary;

    this.backgroundField!.setLabels(labels.backgroundField);
    this.backdropField!.setLabels(labels.backdropField);

    this.backdropTextElement.textContent = labels.backdrop;

    this.backdropOptions.system.textContent = labels.system;
    this.backdropOptions.black.textContent = labels.black;
    this.backdropOptions.white.textContent = labels.white;
    this.backdropOptions.gray.textContent = labels.gray;
    this.backdropOptions.custom.textContent = labels.custom;

    this.systemNoteElement.textContent = labels.systemNote;

    this.statesSummaryElement.textContent = labels.states;

    this.policyTextElement.textContent = labels.textPolicy;
    this.preserveOption.textContent = labels.preserveDefault;
    this.recalculateOption.textContent = labels.recalculate;
    this.policyHintElement.textContent = labels.policyHint;

    this.resetBackgroundButtonElement.textContent = labels.resetBackground;

    this.resetBackdropButtonElement.textContent = labels.resetBackdrop;

    this.resetStatesButtonElement.textContent = labels.resetStates;

    for (const [state, editor] of this.stateEditors) {
      editor.legend.textContent = labels[state];
      editor.modeLabel.textContent = labels.stateMode;

      editor.options.default.textContent = labels.useDefault;
      editor.options.shade.textContent = labels.mix;
      editor.options.color.textContent = labels.ownColor;

      editor.darker.textContent = labels.darker;
      editor.lighter.textContent = labels.lighter;

      editor.range.setAttribute(
        "aria-label",
        `${labels[state]}: ${labels.mix}`,
      );

      editor.hint.textContent = labels.mixHint;

      editor.colorField.setLabels(
        state === "hover" ? labels.hoverField : labels.activeField,
      );
    }
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Scene editor has been disposed");
    }
  }
}
