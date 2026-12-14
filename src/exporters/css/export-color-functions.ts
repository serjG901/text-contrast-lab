import {
  copyConfiguration,
  copyVariant,
} from "../../domain/experiment/configuration";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import { STATES } from "../../domain/scene/scene";

import type { State } from "../../domain/scene/scene";

import { compileParameterizedSceneCSS } from "./scene-css";

import type { SceneCSSBody, SceneCSSMethod } from "./scene-css";

import type { ExportSource } from "./export-color-class";

import { opaque, toCSS } from "../../domain/colors/srgb";

export interface StateFunctionNames {
  readonly background: string;
  readonly foreground: string;
}

export interface ColorFunctionsExport {
  readonly format: "css-color-functions";
  readonly generatorVersion: 1;

  readonly source: ExportSource;
  readonly scope: "color-scenario";

  /**
   * Describes implementation status, not browser capability.
   * A separate execution check is required.
   */
  readonly verification: "required";

  readonly css: string;

  /**
   * Usage is separate from function definitions.
   * The panel can display or copy it independently.
   */
  readonly exampleCSS: string;

  readonly functions: Readonly<Record<State, StateFunctionNames>>;

  readonly scenarios: Readonly<Record<State, SceneCSSBody>>;
}

const FUNCTION_NAMES: Readonly<Record<State, StateFunctionNames>> = {
  default: {
    background: "--tcl-background",
    foreground: "--tcl-text",
  },

  hover: {
    background: "--tcl-background-hover",
    foreground: "--tcl-text-hover",
  },

  active: {
    background: "--tcl-background-active",
    foreground: "--tcl-text-active",
  },
};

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
    throw new Error("missing-pinned-variant");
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

function functionRule(
  name: string,
  scenario: SceneCSSBody,
  result: string,
): string {
  /*
   * Untyped parameters keep this initial export independent
   * of additional typed-parameter syntax.
   *
   * The documented argument contract remains mandatory.
   */
  return `@function ${name}(--base, --opacity, --surface) {
${indent(scenario.declarations, 2)}

  result: ${result};
}`;
}

function example(configuration: ExperimentConfiguration): string {
  const background = configuration.scene.background.color;

  /*
   * The function contract separates opaque base coordinates
   * from source alpha.
   *
   * Formatting does not quantize the selected row to HEX.
   */
  const base = toCSS(opaque(background.channels));
  const alpha = String(background.alpha);
  const backdrop = toCSS(configuration.scene.backdrop);

  const declarations = `.example-surface {
  --example-base: ${base};
  --example-alpha: ${alpha};
  --example-backdrop: ${backdrop};

  background-color: var(--example-backdrop);
}

.example-component {
  background-color: --tcl-background(
    var(--example-base),
    var(--example-alpha),
    var(--example-backdrop)
  );

  color: --tcl-text(
    var(--example-base),
    var(--example-alpha),
    var(--example-backdrop)
  );
}`;

  if (configuration.presentation.kind !== "button") {
    return declarations;
  }

  return `${declarations}

.example-component:hover {
  background-color: --tcl-background-hover(
    var(--example-base),
    var(--example-alpha),
    var(--example-backdrop)
  );

  color: --tcl-text-hover(
    var(--example-base),
    var(--example-alpha),
    var(--example-backdrop)
  );
}

.example-component:active {
  background-color: --tcl-background-active(
    var(--example-base),
    var(--example-alpha),
    var(--example-backdrop)
  );

  color: --tcl-text-active(
    var(--example-base),
    var(--example-alpha),
    var(--example-backdrop)
  );
}`;
}

/**
 * Parameterized color-scenario export.
 *
 * Definitions use the same scene compiler as the concrete preview.
 * Function execution must be verified independently.
 *
 * No JS composition or model selection is performed here.
 */
export function exportColorFunctions(
  configuration: ExperimentConfiguration,
  source: ExportSource,
): ColorFunctionsExport {
  const snapshot = copyConfiguration(configuration);
  const method = selectMethod(snapshot, source);

  const bindings = {
    base: "var(--base)",
    alpha: "var(--opacity)",
    backdrop: "var(--surface)",
  };

  const compile = (state: State): SceneCSSBody =>
    compileParameterizedSceneCSS(
      snapshot.scene,
      method,
      state,
      snapshot.textPolicy,
      bindings,
    );

  const scenarios: Record<State, SceneCSSBody> = {
    default: compile("default"),
    hover: compile("hover"),
    active: compile("active"),
  };

  const definitions = STATES.flatMap((state) => {
    const scenario = scenarios[state];
    const names = FUNCTION_NAMES[state];

    return [
      functionRule(names.background, scenario, scenario.backgroundColor),

      functionRule(names.foreground, scenario, scenario.foregroundColor),
    ];
  }).join("\n\n");

  const css = `/*
 * Text Contrast Lab
 * Format: css-color-functions
 * Generator: 1
 * Source: ${source}
 *
 * Experimental until verified in the target browser.
 *
 * Arguments:
 * --base: opaque, in-gamut sRGB color;
 * --opacity: number from 0 to 1;
 * --surface: known opaque, in-gamut sRGB backdrop.
 *
 * Use the matching background and text functions together.
 * The actual surface must match --surface.
 *
 * Model parameters, text paints and state rules are embedded.
 * An explicit state color keeps its own configured alpha.
 *
 * Geometry, typography and font files are not included.
 *
 * Do not assume that an earlier color declaration provides
 * a safe fallback when a custom function cannot execute.
 */

${definitions}
`;

  return {
    format: "css-color-functions",
    generatorVersion: 1,

    source,
    scope: "color-scenario",
    verification: "required",

    css,
    exampleCSS: example(snapshot),

    functions: {
      default: { ...FUNCTION_NAMES.default },
      hover: { ...FUNCTION_NAMES.hover },
      active: { ...FUNCTION_NAMES.active },
    },

    scenarios,
  };
}
