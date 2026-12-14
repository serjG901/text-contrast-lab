import type { Scene, State, TextPolicy } from "../../domain/scene/scene";

import { foregroundState } from "../../domain/scene/scene";

import type { WeightedRGBModel } from "../../domain/models/weighted-rgb";

import { copyTextPaints } from "../../domain/experiment/evaluate";

import type { TextPaints } from "../../domain/experiment/evaluate";

import { compileWeightedCSS } from "./weighted-css";

import { createSceneExpressions } from "./scene-expressions";

import type {
  SceneExpressionBindings,
  SceneExpressions,
} from "./scene-expressions";

export type SceneCSSMethod =
  | {
      readonly kind: "native";
    }
  | {
      readonly kind: "weighted";
      readonly model: WeightedRGBModel;
      readonly paints: TextPaints;
    };

export interface SceneCSSBody {
  readonly state: State;
  readonly selectionState: State;

  readonly declarations: string;

  readonly backgroundColor: string;
  readonly backdropColor: string;
  readonly compositeColor: string;

  readonly foregroundColor: string;
  readonly branchColor: string;
}

export interface SceneCSS extends SceneCSSBody {
  readonly version: 2;
  readonly composition: "source-over-encoded-srgb";

  readonly supportsConditions: readonly string[];
}

function syntaxCondition(expression: string): string {
  return `(color: ${expression})`;
}

/**
 * Expands only the known output of our weighted compiler.
 *
 * Not a general CSS/custom-property parser.
 * The generated structure is covered by tests.
 */
function resolveWeightedCheck(
  expression: string,
  variables: string,
  selectionBackground: string,
): string {
  const score = variables.match(/--tcl-score:\s*([^;]+);/)?.[1];

  const light = variables.match(/--tcl-light:\s*([^;]+);/)?.[1];

  if (!score || !light) {
    throw new Error("invalid-generated-weighted-css");
  }

  const resolvedLight = light.replaceAll("var(--tcl-score)", score);

  return expression
    .replaceAll("var(--tcl-light)", resolvedLight)
    .replaceAll("var(--tcl-selection-bg)", selectionBackground);
}

function compileBody(
  expressions: SceneExpressions,
  method: SceneCSSMethod,
  visibleState: State,
  policy: TextPolicy,
): {
  body: SceneCSSBody;
  weightedVariables: string | null;
} {
  const selection = foregroundState(visibleState, policy);

  const declarations = [
    `--tcl-backdrop: ${expressions.backdrop};`,

    `--tcl-bg-default: ${expressions.backgrounds.default};`,
    `--tcl-bg-hover: ${expressions.backgrounds.hover};`,
    `--tcl-bg-active: ${expressions.backgrounds.active};`,

    `--tcl-composite-default: ${expressions.composites.default};`,
    `--tcl-composite-hover: ${expressions.composites.hover};`,
    `--tcl-composite-active: ${expressions.composites.active};`,

    `--tcl-visible-bg: var(--tcl-bg-${visibleState});`,
    `--tcl-visible-composite: var(--tcl-composite-${visibleState});`,
    `--tcl-selection-bg: var(--tcl-composite-${selection});`,
  ];

  let foregroundColor: string;
  let branchColor: string;
  let weightedVariables: string | null = null;

  if (method.kind === "native") {
    foregroundColor = "contrast-color(var(--tcl-selection-bg))";
    branchColor = foregroundColor;
  } else {
    const paints = copyTextPaints(method.paints);

    const weighted = compileWeightedCSS(method.model, paints);

    weightedVariables = weighted.variables;

    declarations.push(weighted.variables);

    foregroundColor = weighted.foregroundColor;
    branchColor = weighted.branchColor;
  }

  return {
    body: {
      state: visibleState,
      selectionState: selection,

      declarations: declarations.join("\n\n"),

      backgroundColor: "var(--tcl-visible-bg)",
      backdropColor: expressions.backdrop,

      compositeColor: "var(--tcl-visible-composite)",

      foregroundColor,
      branchColor,
    },

    weightedVariables,
  };
}

/**
 * Concrete scene compilation for browser preview and class export.
 *
 * Support conditions contain no unresolved scene arguments.
 */
export function compileSceneCSS(
  scene: Scene,
  method: SceneCSSMethod,
  visibleState: State,
  policy: TextPolicy,
): SceneCSS {
  const expressions = createSceneExpressions(scene);

  const compiled = compileBody(expressions, method, visibleState, policy);

  const selection = compiled.body.selectionState;

  const supportsConditions = [
    syntaxCondition(expressions.backgrounds[visibleState]),

    syntaxCondition(expressions.composites[visibleState]),

    syntaxCondition(expressions.composites[selection]),
  ];

  if (method.kind === "native") {
    supportsConditions.push(
      syntaxCondition(`contrast-color(${expressions.composites[selection]})`),
    );
  } else {
    const variables = compiled.weightedVariables;

    if (variables === null) {
      throw new Error("missing-weighted-variables");
    }

    supportsConditions.push(
      syntaxCondition(
        resolveWeightedCheck(
          compiled.body.foregroundColor,
          variables,
          expressions.composites[selection],
        ),
      ),

      syntaxCondition(
        resolveWeightedCheck(
          compiled.body.branchColor,
          variables,
          expressions.composites[selection],
        ),
      ),
    );
  }

  return {
    ...compiled.body,

    version: 2,
    composition: "source-over-encoded-srgb",

    supportsConditions,
  };
}

/**
 * Symbolic compilation for generated CSS functions.
 *
 * This returns the same scenario body with parameter expressions.
 * It deliberately does not claim feature support.
 *
 * Function definition and invocation require execution tests.
 */
export function compileParameterizedSceneCSS(
  scene: Scene,
  method: SceneCSSMethod,
  visibleState: State,
  policy: TextPolicy,
  bindings: SceneExpressionBindings,
): SceneCSSBody {
  const expressions = createSceneExpressions(scene, bindings);

  return compileBody(expressions, method, visibleState, policy).body;
}
