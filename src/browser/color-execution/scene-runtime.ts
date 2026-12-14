import type { OpaqueSRGB } from "../../domain/colors/srgb";

import { STATES } from "../../domain/scene/scene";

import type { Scene, State, TextPolicy } from "../../domain/scene/scene";

import type { TextBranch } from "../../domain/models/weighted-rgb";

import { evaluateWCAG2 } from "../../domain/metrics/wcag2";

import type { WCAG2Result } from "../../domain/metrics/wcag2";

import { compileSceneCSS } from "../../exporters/css/scene-css";

import type { SceneCSS, SceneCSSMethod } from "../../exporters/css/scene-css";

import { branchFromColor, readComputedSRGB } from "./read-color";

import type { ReadColorResult } from "./read-color";

export type CSSFailureStatus =
  | "unsupported"
  | "invalid-result"
  | "unparsed"
  | "outside-domain"
  | "forced-colors";

export interface CSSStateSuccess {
  readonly status: "ok";
  readonly source: "css";

  readonly state: State;
  readonly selectionState: State;

  readonly branch: TextBranch;

  /**
   * Both colors are observed from the compiled CSS scenario.
   * Background is not substituted from JS composition.
   */
  readonly background: OpaqueSRGB;
  readonly foreground: OpaqueSRGB;

  /**
   * Kept as the foreground serialization for compatibility
   * with the experiment result contract.
   */
  readonly serialized: string;

  readonly observed: {
    readonly background: string;
    readonly branch: string;
    readonly foreground: string;
  };

  readonly metrics: {
    readonly wcag2: WCAG2Result;
  };
}

export interface CSSStateFailure {
  readonly status: CSSFailureStatus;

  readonly state: State;
  readonly selectionState: State;

  readonly serialized: readonly string[];
}

export type CSSStateResult = CSSStateSuccess | CSSStateFailure;

export interface CSSSceneExecution {
  readonly execution: "css";
  readonly runtimeVersion: 1;

  /**
   * Execution unavailable for a state does not erase
   * the generated scenario needed for diagnostics.
   */
  readonly scenarios: Readonly<Record<State, SceneCSS>>;

  readonly states: Readonly<Record<State, CSSStateResult>>;
}

interface ProbeSet {
  readonly background: HTMLSpanElement;
  readonly branch: HTMLSpanElement;
  readonly foreground: HTMLSpanElement;
}

export interface ProbeRead {
  readonly background: ReadColorResult;
  readonly branch: ReadColorResult;
  readonly foreground: ReadColorResult;
}

export interface StateRead {
  readonly state: State;
  readonly first: ProbeRead;
  readonly second: ProbeRead;
}

let nextExecutionId = 0;

const SENTINELS = [
  "color(srgb 0.11 0.23 0.37)",
  "color(srgb 0.73 0.41 0.19)",
] as const;

function equalColors(first: ReadColorResult, second: ReadColorResult): boolean {
  return (
    first.status === "ok" &&
    second.status === "ok" &&
    first.color.channels.every(
      (channel, index) => channel === second.color.channels[index],
    )
  );
}

function readSet(probes: ProbeSet): ProbeRead {
  return {
    background: readComputedSRGB(probes.background),
    branch: readComputedSRGB(probes.branch),
    foreground: readComputedSRGB(probes.foreground),
  };
}

function serializedReads(first: ProbeRead, second: ProbeRead): string[] {
  return [
    first.background.serialized,
    second.background.serialized,

    first.branch.serialized,
    second.branch.serialized,

    first.foreground.serialized,
    second.foreground.serialized,
  ];
}

function failure(
  scenario: Pick<SceneCSS, "state" | "selectionState">,
  status: CSSFailureStatus,
  serialized: readonly string[] = [],
): CSSStateFailure {
  return {
    status,

    state: scenario.state,
    selectionState: scenario.selectionState,

    serialized,
  };
}

export function interpretCSSState(
  scenario: Pick<SceneCSS, "state" | "selectionState">,
  reads: StateRead,
): CSSStateResult {
  const { first, second } = reads;

  const all = [
    first.background,
    first.branch,
    first.foreground,

    second.background,
    second.branch,
    second.foreground,
  ];

  const serialized = serializedReads(first, second);

  if (all.some((result) => result.status === "unparsed")) {
    return failure(scenario, "unparsed", serialized);
  }

  if (all.some((result) => result.status === "outside-domain")) {
    return failure(scenario, "outside-domain", serialized);
  }

  /*
   * A successful expression must not depend on which
   * non-binary foreground it would otherwise inherit.
   *
   * This is an execution control, not proof of the arithmetic.
   */
  if (
    !equalColors(first.background, second.background) ||
    !equalColors(first.branch, second.branch) ||
    !equalColors(first.foreground, second.foreground)
  ) {
    return failure(scenario, "invalid-result", serialized);
  }

  if (
    first.background.status !== "ok" ||
    first.branch.status !== "ok" ||
    first.foreground.status !== "ok"
  ) {
    return failure(scenario, "invalid-result", serialized);
  }

  const branch = branchFromColor(first.branch.color);

  if (branch === null) {
    return failure(scenario, "invalid-result", serialized);
  }

  return {
    status: "ok",
    source: "css",

    state: scenario.state,
    selectionState: scenario.selectionState,

    branch,

    background: first.background.color,
    foreground: first.foreground.color,

    serialized: first.foreground.serialized,

    observed: {
      background: first.background.serialized,
      branch: first.branch.serialized,
      foreground: first.foreground.serialized,
    },

    metrics: {
      wcag2: evaluateWCAG2({
        background: first.background.color,
        foreground: first.foreground.color,
      }),
    },
  };
}

function createProbes(
  wrapper: HTMLElement,
  classes: {
    background: string;
    branch: string;
    foreground: string;
  },
): ProbeSet {
  const background = document.createElement("span");
  const branch = document.createElement("span");
  const foreground = document.createElement("span");

  background.className = classes.background;
  branch.className = classes.branch;
  foreground.className = classes.foreground;

  for (const element of [background, branch, foreground]) {
    element.textContent = "x";
  }

  wrapper.append(background, branch, foreground);

  return { background, branch, foreground };
}

function scenarioRule(
  scenario: SceneCSS,
  classes: {
    background: string;
    branch: string;
    foreground: string;
  },
): string {
  /*
   * Declarations live directly on every receiving element.
   * Relative-color channel expressions are not resolved
   * as registered standalone numeric properties.
   */
  return `
    .${classes.background},
    .${classes.branch},
    .${classes.foreground} {
      ${scenario.declarations}
    }

    .${classes.background} {
      color: ${scenario.compositeColor};
    }

    .${classes.branch} {
      color: ${scenario.branchColor};
    }

    .${classes.foreground} {
      color: ${scenario.foregroundColor};
    }
  `;
}

/**
 * Executes the complete CSS color scenario.
 *
 * This module does not call resolveScene(), over(),
 * shade() or a JS foreground-selection function.
 *
 * It does not render the visible scene. It observes the
 * CSS-generated composite, branch and foreground.
 */
export function executeSceneCSS(
  scene: Scene,
  method: SceneCSSMethod,
  policy: TextPolicy,
): CSSSceneExecution {
  const scenarios: Record<State, SceneCSS> = {
    default: compileSceneCSS(scene, method, "default", policy),

    hover: compileSceneCSS(scene, method, "hover", policy),

    active: compileSceneCSS(scene, method, "active", policy),
  };

  const states = {} as Record<State, CSSStateResult>;

  if (matchMedia("(forced-colors: active)").matches) {
    for (const state of STATES) {
      states[state] = failure(scenarios[state], "forced-colors");
    }

    return {
      execution: "css",
      runtimeVersion: 1,
      scenarios,
      states,
    };
  }

  const executable = STATES.filter((state) => {
    const supported = scenarios[state].supportsConditions.every((condition) =>
      CSS.supports(condition),
    );

    if (!supported) {
      states[state] = failure(scenarios[state], "unsupported");
    }

    return supported;
  });

  if (executable.length === 0) {
    return {
      execution: "css",
      runtimeVersion: 1,
      scenarios,
      states,
    };
  }

  const executionId = ++nextExecutionId;

  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.setAttribute("translate", "no");

  host.style.position = "absolute";
  host.style.left = "-100000px";
  host.style.top = "0";
  host.style.visibility = "hidden";
  host.style.pointerEvents = "none";

  const style = document.createElement("style");

  const probes = new Map<State, readonly [ProbeSet, ProbeSet]>();

  try {
    const rules: string[] = [];

    /*
     * Write phase.
     */
    for (const state of executable) {
      const prefix = `tcl-scene-${executionId}-${state}`;

      const classes = {
        background: `${prefix}-background`,
        branch: `${prefix}-branch`,
        foreground: `${prefix}-foreground`,
      };

      rules.push(scenarioRule(scenarios[state], classes));

      const wrappers = SENTINELS.map((sentinel) => {
        const wrapper = document.createElement("div");
        wrapper.style.color = sentinel;

        const set = createProbes(wrapper, classes);
        host.append(wrapper);

        return set;
      });

      probes.set(state, [wrappers[0], wrappers[1]]);
    }

    style.textContent = rules.join("\n");

    document.head.append(style);
    document.body.append(host);

    /*
     * Read phase: no DOM updates between these reads.
     */
    const reads: StateRead[] = executable.map((state) => {
      const [first, second] = probes.get(state)!;

      return {
        state,
        first: readSet(first),
        second: readSet(second),
      };
    });

    /*
     * Interpretation phase.
     */
    for (const read of reads) {
      states[read.state] = interpretCSSState(scenarios[read.state], read);
    }

    return {
      execution: "css",
      runtimeVersion: 1,
      scenarios,
      states,
    };
  } finally {
    host.remove();
    style.remove();
  }
}
