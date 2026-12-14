import { assertWeightedModel } from "../../domain/models/weighted-rgb";

import type { WeightedRGBModel } from "../../domain/models/weighted-rgb";

import { copyTextPaints } from "../../domain/experiment/evaluate";

import type { TextPaints } from "../../domain/experiment/evaluate";

export interface WeightedCSS {
  /**
   * Shared local declarations.
   * Keep them on the element receiving the color declaration.
   */
  readonly variables: string;

  /**
   * Opaque white for the light branch, black for the dark branch.
   * Diagnostic output, independent of configured text paints.
   */
  readonly branchColor: string;

  /**
   * Actual configured foreground paint.
   */
  readonly foregroundColor: string;

  /**
   * Syntax check for the actual foreground expression.
   * Custom-property substitution must still be tested by execution.
   */
  readonly supportsCondition: string;
}

function number(value: number): string {
  return Object.is(value, -0) ? "0" : String(value);
}

function scoreExpression(model: WeightedRGBModel): string {
  const terms: string[] = [];
  const denominator: string[] = [];

  model.weights.forEach((weight, index) => {
    if (weight === 0) return;

    const channel = "rgb"[index];

    const value = model.power.enabled
      ? `pow(${channel}, ${number(model.power.exponent)})`
      : channel;

    terms.push(weight === 1 ? value : `${number(weight)} * ${value}`);

    denominator.push(number(weight));
  });

  const numerator = terms.length === 1 ? terms[0] : `(${terms.join(" + ")})`;

  const divisor =
    denominator.length === 1 ? denominator[0] : `(${denominator.join(" + ")})`;

  return divisor === "1" ? numerator : `${numerator} / ${divisor}`;
}

function switchExpression(score: string, threshold: number): string {
  return `clamp(0, round(up, ` + `${number(threshold)} - (${score}), 1), 1)`;
}

function relativeColor(
  background: string,
  channels: readonly string[],
): string {
  return `color(
  from ${background} srgb
  ${channels.join("\n  ")}
  / 1
)`;
}

/**
 * Interpolates between configured dark/light channel constants.
 *
 * lightSwitch is binary:
 * 0 => dark paint;
 * 1 => light paint.
 *
 * Subtraction stays in CSS instead of being evaluated and
 * rounded during generation.
 */
function paintChannels(paints: TextPaints, lightSwitch: string): string[] {
  return paints.dark.channels.map((dark, index) => {
    const light = paints.light.channels[index];

    if (dark === light) return number(dark);

    if (dark === 0 && light === 1) {
      return lightSwitch;
    }

    if (dark === 1 && light === 0) {
      return `calc(1 - (${lightSwitch}))`;
    }

    return (
      `calc(${number(dark)} + ` +
      `(${number(light)} - ${number(dark)}) * ` +
      `(${lightSwitch}))`
    );
  });
}

/**
 * Generates CSS for opaque, in-gamut sRGB selection inputs.
 *
 * selectionBackground is a trusted CSS fragment generated
 * by the application, not arbitrary imported CSS.
 */
export function compileWeightedCSS(
  model: WeightedRGBModel,
  textPaints: TextPaints,
  selectionBackground = "var(--tcl-selection-bg)",
): WeightedCSS {
  assertWeightedModel(model);

  const paints = copyTextPaints(textPaints);
  const score = scoreExpression(model);

  const directSwitch = switchExpression(score, model.threshold);

  const variableSwitch = switchExpression("var(--tcl-score)", model.threshold);

  const branchChannel = "var(--tcl-light)";

  const foregroundChannels = paintChannels(paints, branchChannel);

  const supportChannels = paintChannels(paints, directSwitch);

  const supportColor = relativeColor(
    "color(srgb 0.25 0.5 0.75)",
    supportChannels,
  );

  return {
    variables: [
      `--tcl-score: calc(${score});`,
      `--tcl-light: ${variableSwitch};`,
    ].join("\n"),

    branchColor: relativeColor(selectionBackground, [
      branchChannel,
      branchChannel,
      branchChannel,
    ]),

    foregroundColor: relativeColor(selectionBackground, foregroundChannels),

    supportsCondition: `(color: ${supportColor})`,
  };
}
