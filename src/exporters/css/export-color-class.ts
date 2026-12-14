import { requireOpaque, toCSS } from "../../domain/colors/srgb";

import type { OpaqueSRGB } from "../../domain/colors/srgb";

import { copyVariant } from "../../domain/experiment/configuration";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import { STATES } from "../../domain/scene/scene";

import type { State } from "../../domain/scene/scene";

import { compileSceneCSS } from "./scene-css";

import type { SceneCSS, SceneCSSMethod } from "./scene-css";

export type ExportSource = "native" | "current" | "pinned";

export interface ColorClassOptions {
  readonly source: ExportSource;

  /**
   * Required explicitly by the caller.
   * A fallback is not a contrast guarantee.
   */
  readonly fallback: OpaqueSRGB;
}

export interface ColorClassExport {
  readonly format: "css-color-class";
  readonly generatorVersion: 1;

  readonly source: ExportSource;

  /**
   * This artifact covers color behavior only.
   * It is not the complete component presentation.
   */
  readonly scope: "color-scenario";

  readonly css: string;

  readonly selectors: {
    readonly backdrop: ".tcl-backdrop";
    readonly component: ".tcl-component";
  };

  readonly scenarios: Readonly<Record<State, SceneCSS>>;
}

export class CSSExportError extends Error {
  constructor(public readonly code: "missing-pinned-variant") {
    super(code);
    this.name = "CSSExportError";
  }
}

function selectMethod(
  configuration: ExperimentConfiguration,
  source: ExportSource,
): SceneCSSMethod {
  if (source === "native") {
    return { kind: "native" };
  }

  const selected =
    source === "current" ? configuration.current : configuration.pinned;

  if (selected === null) {
    throw new CSSExportError("missing-pinned-variant");
  }

  const variant = copyVariant(selected);

  return {
    kind: "weighted",
    model: variant.model,
    paints: variant.paints,
  };
}

function indent(text: string, spaces: number): string {
  const prefix = " ".repeat(spaces);

  return text
    .split("\n")
    .map((line) => (line === "" ? "" : prefix + line))
    .join("\n");
}

function stateSelectors(state: State, nativeInteraction: boolean): string {
  if (state === "default") {
    return ".tcl-component";
  }

  const selectors = [`.tcl-component[data-tcl-state="${state}"]`];

  /*
   * An explicit data-tcl-state overrides automatic pointer state.
   * This allows a standalone example to hold any state.
   *
   * Automatic pseudo-classes apply only to a button sample.
   */
  if (nativeInteraction) {
    selectors.push(`.tcl-component:not([data-tcl-state]):${state}`);
  }

  return selectors.join(",\n");
}

function stateRule(scenario: SceneCSS, nativeInteraction: boolean): string {
  return `${stateSelectors(scenario.state, nativeInteraction)} {
${indent(scenario.declarations, 2)}

  background-color: ${scenario.backgroundColor};
  color: ${scenario.foregroundColor};
}`;
}

function usageExample(
  kind: ExperimentConfiguration["presentation"]["kind"],
): string {
  const component =
    kind === "button"
      ? '<button class="tcl-component" type="button">Sample</button>'
      : kind === "tag"
        ? '<span class="tcl-component">Sample</span>'
        : '<div class="tcl-component">Sample text</div>';

  return `/*
 * HTML usage example:
 *
 * <div class="tcl-backdrop">
 *   ${component}
 * </div>
 *
 * The wrapper supplies the known opaque backdrop.
 * Its color must match the actual surface used by the component.
 *
 * To hold a state explicitly, add to .tcl-component:
 * data-tcl-state="default"
 * data-tcl-state="hover"
 * data-tcl-state="active"
 *
 * Use only one data-tcl-state value at a time.
 * Remove the attribute to restore automatic button interaction.
 *
 * These rules export color behavior only.
 * Add your component's geometry, typography and focus styles.
 */`;
}

/**
 * Exports the same color scenario used by CSS preview.
 *
 * Does not perform JS composition or JS text selection.
 *
 * This format intentionally does not export geometry,
 * typography, surrounding application styles or font files.
 */
export function exportColorClass(
  configuration: ExperimentConfiguration,
  options: ColorClassOptions,
): ColorClassExport {
  const fallback = requireOpaque(options.fallback);

  /*
   * Capture input so the returned artifact belongs to one
   * configuration, not a subsequently edited object.
   */
  const snapshot = structuredClone(configuration);
  const method = selectMethod(snapshot, options.source);

  const scenarios: Record<State, SceneCSS> = {
    default: compileSceneCSS(
      snapshot.scene,
      method,
      "default",
      snapshot.textPolicy,
    ),

    hover: compileSceneCSS(
      snapshot.scene,
      method,
      "hover",
      snapshot.textPolicy,
    ),

    active: compileSceneCSS(
      snapshot.scene,
      method,
      "active",
      snapshot.textPolicy,
    ),
  };

  const conditions = [
    ...new Set(STATES.flatMap((state) => scenarios[state].supportsConditions)),
  ];

  const supports = conditions.join("\n  and ");

  /*
   * Hover is emitted before active, so active wins when
   * both native pseudo-classes match.
   */
  const rules = STATES.map((state) =>
    stateRule(scenarios[state], snapshot.presentation.kind === "button"),
  ).join("\n\n");

  const backdrop = scenarios.default.backdropColor;

  const css = `/*
 * Text Contrast Lab
 * Format: css-color-class
 * Generator: 1
 * Source: ${options.source}
 * Composition: source-over in encoded sRGB
 *
 * Color rules only: geometry and typography are not included.
 *
 * Required structure:
 * .tcl-backdrop > .tcl-component
 *
 * The backdrop must match the actual surface below the component.
 * Keep these declarations on the component itself.
 *
 * Optional explicit state:
 * data-tcl-state="default" | "hover" | "active"
 *
 * Without data-tcl-state, button samples use :hover and :active.
 * Other sample types remain in default.
 *
 * The fallback does not guarantee contrast and does not
 * reproduce all state behavior in unsupported browsers.
 */

.tcl-backdrop {
  background-color: ${backdrop};
}

.tcl-component {
  background-color: ${toCSS(snapshot.scene.background.color)};
  color: ${toCSS(fallback)};
}

@supports ${supports} {
${indent(rules, 2)}
}

${usageExample(snapshot.presentation.kind)}
`;

  return {
    format: "css-color-class",
    generatorVersion: 1,

    source: options.source,
    scope: "color-scenario",

    css,

    selectors: {
      backdrop: ".tcl-backdrop",
      component: ".tcl-component",
    },

    scenarios,
  };
}
