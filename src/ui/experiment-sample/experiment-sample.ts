import "./experiment-sample.css";

import { requireOpaque } from "../../domain/colors/srgb";

import type { OpaqueSRGB } from "../../domain/colors/srgb";

import {
  assertGeometry,
  assertSampleKind,
  sampleText,
} from "../../domain/experiment/presentation";

import type {
  SampleContent,
  SampleGeometry,
  SampleKind,
} from "../../domain/experiment/presentation";

import { assertTypography } from "../../domain/typography/typography";

import type { Typography } from "../../domain/typography/typography";

import { STATES } from "../../domain/scene/scene";

import type { State } from "../../domain/scene/scene";

import { applyComponentStyle } from "../../browser/presentation/component-style";

import { readComputedSRGB } from "../../browser/color-execution/read-color";

import type { ReadColorResult } from "../../browser/color-execution/read-color";

import type { CSSStateResult } from "../../browser/color-execution/scene-runtime";

import type { SceneCSS } from "../../exporters/css/scene-css";

import type { FontBinding } from "../../browser/fonts/font-binding";

export interface ExperimentSampleValue {
  readonly kind: SampleKind;

  readonly content: SampleContent;
  readonly geometry: SampleGeometry;
  readonly typography: Typography;

  /**
   * Temporary presentation resource, not portable configuration.
   */
  readonly fontBinding?: FontBinding;

  readonly scenarios: Readonly<Record<State, SceneCSS>>;
  readonly results: Readonly<Record<State, CSSStateResult>>;

  readonly state: State;
  readonly accessibleName: string;
}

export type SampleInspection =
  | {
      readonly status: "matches";
      readonly state: State;
      readonly foreground: OpaqueSRGB;
      readonly composite: OpaqueSRGB;
    }
  | {
      readonly status:
        | "not-ready"
        | "execution-unavailable"
        | "unparsed"
        | "outside-domain"
        | "mismatch"
        | "forced-colors";

      readonly state: State;

      readonly observed: {
        readonly foreground: string | null;
        readonly composite: string | null;
      };
    };

let nextSampleId = 0;

function sameColor(actual: OpaqueSRGB, expected: OpaqueSRGB): boolean {
  return actual.channels.every(
    (channel, index) => channel === expected.channels[index],
  );
}

function declarationRule(
  selector: string,
  scenario: SceneCSS,
  output: "foreground" | "composite",
): string {
  const result =
    output === "foreground"
      ? `
      background-color: ${scenario.backgroundColor};
      color: ${scenario.foregroundColor};
    `
      : `color: ${scenario.compositeColor};`;

  return `
    ${selector} {
      ${scenario.declarations}
      ${result}
    }
  `;
}

/**
 * Shared visible representation of a two-layer scene.
 *
 * The component background is rendered over the opaque backdrop.
 * No independent surrounding color exists.
 *
 * This view does not calculate composition or select text in JS.
 */
export class ExperimentSample {
  readonly element = document.createElement("div");

  private readonly stageElement = document.createElement("div");

  private readonly compositeProbeElement = document.createElement("span");

  private readonly styleElement = document.createElement("style");
  private readonly textElement = document.createElement("span");

  private componentElement:
    | HTMLDivElement
    | HTMLSpanElement
    | HTMLButtonElement;

  private readonly events = new AbortController();

  private readonly sampleId = `tcl-visible-sample-${++nextSampleId}`;

  private currentValue: ExperimentSampleValue | null = null;
  private currentKind: SampleKind = "block";
  private currentState: State = "default";

  private disposed = false;

  constructor() {
    this.element.className = "tcl-experiment-sample";
    this.element.dataset.sampleId = this.sampleId;
    this.element.dataset.state = this.currentState;

    this.stageElement.className = "tcl-experiment-sample__stage";

    /*
     * Controlled inherited foreground for detecting invalid color.
     * This property does not change the backdrop surface.
     */
    this.stageElement.style.color = "color(srgb 0.11 0.23 0.37)";

    this.componentElement = this.createComponent("block");

    this.textElement.dir = "auto";
    this.textElement.setAttribute("translate", "no");

    this.componentElement.append(this.textElement);

    this.compositeProbeElement.className =
      "tcl-experiment-sample__composite-probe";

    this.compositeProbeElement.textContent = "x";
    this.compositeProbeElement.setAttribute("aria-hidden", "true");

    this.stageElement.append(this.componentElement, this.compositeProbeElement);

    this.element.append(this.styleElement, this.stageElement);

    this.element.addEventListener(
      "click",
      (event) => {
        if (
          this.currentKind === "button" &&
          event.target instanceof Node &&
          this.componentElement.contains(event.target)
        ) {
          event.preventDefault();
        }
      },
      { signal: this.events.signal },
    );
  }

  /**
   * Write phase.
   * Prepare all columns before reading their computed styles.
   */
  prepare(value: ExperimentSampleValue): void {
    this.assertActive();

    assertSampleKind(value.kind);
    assertGeometry(value.geometry);
    assertTypography(value.typography);

    this.currentValue = value;

    if (value.kind !== this.currentKind) {
      this.replaceComponent(value.kind);
    }

    this.element.dataset.kind = value.kind;
    this.element.setAttribute("role", "group");
    this.element.setAttribute("aria-label", value.accessibleName);

    this.textElement.textContent = sampleText(value.kind, value.content);

    applyComponentStyle(
      this.componentElement,
      value.kind,
      value.geometry,
      value.typography,
      value.fontBinding,
    );

    this.element.style.setProperty(
      "--experiment-scene-width",
      `${value.geometry.sceneWidth}px`,
    );

    /*
     * One physical backdrop.
     * The comparison owner applies the same color to the gaps.
     */
    this.element.style.backgroundColor = value.scenarios.default.backdropColor;

    const root = `[data-sample-id="${this.sampleId}"]`;

    this.styleElement.textContent = STATES.flatMap((state) => {
      const selector = `${root}[data-state="${state}"]`;

      return [
        declarationRule(
          `${selector} .tcl-experiment-sample__component`,
          value.scenarios[state],
          "foreground",
        ),

        declarationRule(
          `${selector} .tcl-experiment-sample__composite-probe`,
          value.scenarios[state],
          "composite",
        ),
      ];
    }).join("\n");

    this.setState(value.state);
  }

  /**
   * Changes the active CSS scenario without rebuilding the DOM.
   */
  setState(state: State): void {
    this.assertActive();

    this.currentState = state;
    this.element.dataset.state = state;

    this.updateAvailability();
  }

  /**
   * Read phase.
   *
   * Compares serialized computed coordinates in this browser.
   * Does not inspect physical screen pixels.
   */
  inspect(): SampleInspection {
    this.assertActive();

    const emptyObserved = {
      foreground: null,
      composite: null,
    };

    if (!this.currentValue || !this.element.isConnected) {
      return {
        status: "not-ready",
        state: this.currentState,
        observed: emptyObserved,
      };
    }

    if (matchMedia("(forced-colors: active)").matches) {
      return {
        status: "forced-colors",
        state: this.currentState,
        observed: emptyObserved,
      };
    }

    const expected = this.currentValue.results[this.currentState];

    if (expected.status !== "ok") {
      return {
        status: "execution-unavailable",
        state: this.currentState,
        observed: emptyObserved,
      };
    }

    const foreground = readComputedSRGB(this.componentElement);

    const composite = readComputedSRGB(this.compositeProbeElement);

    const observed = {
      foreground: foreground.serialized,
      composite: composite.serialized,
    };

    const readFailure = this.readFailure(foreground, composite);

    if (readFailure) {
      return {
        status: readFailure,
        state: this.currentState,
        observed,
      };
    }

    if (foreground.status !== "ok" || composite.status !== "ok") {
      return {
        status: "unparsed",
        state: this.currentState,
        observed,
      };
    }

    if (
      !sameColor(foreground.color, expected.foreground) ||
      !sameColor(composite.color, expected.background)
    ) {
      return {
        status: "mismatch",
        state: this.currentState,
        observed,
      };
    }

    return {
      status: "matches",
      state: this.currentState,

      foreground: requireOpaque(foreground.color),
      composite: requireOpaque(composite.color),
    };
  }

  /**
   * Presentation phase.
   * The owner renders a localized explanation outside the scene.
   */
  showInspection(inspection: SampleInspection): void {
    this.assertActive();

    if (inspection.state !== this.currentState) return;

    this.setAvailable(inspection.status === "matches");
  }

  dispose(): void {
    if (this.disposed) return;

    this.events.abort();

    this.currentValue = null;
    this.styleElement.remove();
    this.element.remove();

    this.disposed = true;
  }

  private createComponent(
    kind: SampleKind,
  ): HTMLDivElement | HTMLSpanElement | HTMLButtonElement {
    const component =
      kind === "button"
        ? document.createElement("button")
        : kind === "tag"
          ? document.createElement("span")
          : document.createElement("div");

    component.className = "tcl-experiment-sample__component";

    component.setAttribute("translate", "no");
    component.setAttribute("dir", "auto");

    if (component instanceof HTMLButtonElement) {
      component.type = "button";
    }

    return component;
  }

  private replaceComponent(kind: SampleKind): void {
    const hadFocus = document.activeElement === this.componentElement;

    const replacement = this.createComponent(kind);

    replacement.append(this.textElement);
    this.componentElement.replaceWith(replacement);

    this.componentElement = replacement;
    this.currentKind = kind;

    if (hadFocus) {
      this.element.tabIndex = -1;
      this.element.focus({ preventScroll: true });
    }
  }

  private updateAvailability(): void {
    const result = this.currentValue?.results[this.currentState];

    this.setAvailable(result?.status === "ok");
  }

  private setAvailable(available: boolean): void {
    this.textElement.style.visibility = available ? "" : "hidden";

    if (this.componentElement instanceof HTMLButtonElement) {
      this.componentElement.disabled = !available;
    }
  }

  private readFailure(
    foreground: ReadColorResult,
    composite: ReadColorResult,
  ): "unparsed" | "outside-domain" | null {
    if (foreground.status === "unparsed" || composite.status === "unparsed") {
      return "unparsed";
    }

    if (
      foreground.status === "outside-domain" ||
      composite.status === "outside-domain"
    ) {
      return "outside-domain";
    }

    return null;
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Experiment sample has been disposed");
    }
  }
}
