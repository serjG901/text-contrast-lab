import { opaque, toCSS } from "../../domain/colors/srgb";

import { copyConfiguration } from "../../domain/experiment/configuration";

import { foregroundState, STATES } from "../../domain/scene/scene";

import type { Scene, State } from "../../domain/scene/scene";

import type { PaletteColor } from "../../domain/palette/palette";

import { createPaletteSnapshot } from "../../domain/palette/palette-snapshot";

import type { PaletteSnapshot } from "../../domain/palette/palette-snapshot";

import {
  compileParameterizedSceneCSS,
  compileSceneCSS,
} from "../../exporters/css/scene-css";

import type { SceneCSSMethod } from "../../exporters/css/scene-css";

import { interpretCSSState } from "../color-execution/scene-runtime";

import type {
  CSSStateResult,
  ProbeRead,
} from "../color-execution/scene-runtime";

import { readComputedSRGB } from "../color-execution/read-color";

export type PaletteColumnId = "native" | "current" | "pinned";

export interface PaletteColumn {
  readonly id: PaletteColumnId;
}

export interface PaletteRowResult {
  readonly colorId: string;

  readonly columns: Partial<
    Record<PaletteColumnId, Readonly<Record<State, CSSStateResult>>>
  >;
}

export interface EvaluatedPalette {
  readonly version: 1;
  readonly runtime: "tcl-palette-css";
  readonly runtimeVersion: 1;

  readonly snapshot: PaletteSnapshot;

  readonly columns: readonly PaletteColumn[];
  readonly rows: readonly PaletteRowResult[];

  readonly environment: {
    readonly userAgent: string;
  };
}

export interface PaletteProgress {
  readonly completed: number;
  readonly total: number;
}

export interface EvaluatePaletteOptions {
  readonly signal: AbortSignal;
  readonly onProgress?: (progress: PaletteProgress) => void;
}

export class PaletteExecutionError extends Error {
  constructor(public readonly code: "forced-colors") {
    super(code);
    this.name = "PaletteExecutionError";
  }
}

interface ColumnPlan {
  readonly id: PaletteColumnId;
  readonly method: SceneCSSMethod;
  readonly supported: boolean;
}

interface ProbeElements {
  readonly background: HTMLSpanElement;
  readonly branch: HTMLSpanElement;
  readonly foreground: HTMLSpanElement;
}

interface PendingState {
  readonly state: State;
  readonly first: ProbeElements;
  readonly second: ProbeElements;
}

interface PendingColumn {
  readonly id: PaletteColumnId;
  readonly states: readonly PendingState[];
}

interface PendingRow {
  readonly colorId: string;
  readonly columns: readonly PendingColumn[];
}

interface ObservedColumn {
  readonly id: PaletteColumnId;

  readonly states: readonly {
    readonly state: State;
    readonly first: ProbeRead;
    readonly second: ProbeRead;
  }[];
}

const BATCH_SIZE = 12;

const SENTINELS = [
  "color(srgb 0.11 0.23 0.37)",
  "color(srgb 0.73 0.41 0.19)",
] as const;

let nextPaletteExecutionId = 0;

function assertActive(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new DOMException("Palette evaluation aborted", "AbortError");
  }

  if (matchMedia("(forced-colors: active)").matches) {
    throw new PaletteExecutionError("forced-colors");
  }
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function sceneFor(snapshot: PaletteSnapshot, color: PaletteColor): Scene {
  return {
    backdrop: snapshot.configuration.scene.backdrop,
    background: color.input,
    states: snapshot.configuration.scene.states,
  };
}

function columnPlans(snapshot: PaletteSnapshot): ColumnPlan[] {
  const configuration = snapshot.configuration;

  const candidates: Array<{
    id: PaletteColumnId;
    method: SceneCSSMethod;
  }> = [
    {
      id: "native",
      method: { kind: "native" },
    },

    {
      id: "current",

      method: {
        kind: "weighted",
        model: configuration.current.model,
        paints: configuration.current.paints,
      },
    },
  ];

  if (configuration.pinned) {
    candidates.push({
      id: "pinned",

      method: {
        kind: "weighted",
        model: configuration.pinned.model,
        paints: configuration.pinned.paints,
      },
    });
  }

  /*
   * All entries have already passed the same sRGB input boundary.
   * Probe required syntax using one concrete row for every state.
   *
   * Actual execution is still checked independently for each row.
   */
  const firstScene = sceneFor(snapshot, snapshot.colors[0]);

  return candidates.map((candidate) => ({
    ...candidate,

    supported: STATES.every((state) => {
      const scenario = compileSceneCSS(
        firstScene,
        candidate.method,
        state,
        configuration.textPolicy,
      );

      return scenario.supportsConditions.every((condition) =>
        CSS.supports(condition),
      );
    }),
  }));
}

function classNames(prefix: string, column: PaletteColumnId, state: State) {
  const base = `${prefix}-${column}-${state}`;

  return {
    background: `${base}-background`,
    branch: `${base}-branch`,
    foreground: `${base}-foreground`,
  };
}

function createRules(
  snapshot: PaletteSnapshot,
  plans: readonly ColumnPlan[],
  prefix: string,
): string {
  return plans
    .filter((plan) => plan.supported)
    .flatMap((plan) =>
      STATES.map((state) => {
        const names = classNames(prefix, plan.id, state);

        const scenario = compileParameterizedSceneCSS(
          snapshot.configuration.scene,
          plan.method,
          state,
          snapshot.configuration.textPolicy,

          {
            base: "var(--tcl-palette-base)",
            alpha: "var(--tcl-palette-alpha)",
            backdrop: "var(--tcl-palette-backdrop)",
          },
        );

        return `
          .${names.background},
          .${names.branch},
          .${names.foreground} {
            ${scenario.declarations}
          }

          .${names.background} {
            color: ${scenario.compositeColor};
          }

          .${names.branch} {
            color: ${scenario.branchColor};
          }

          .${names.foreground} {
            color: ${scenario.foregroundColor};
          }
        `;
      }),
    )
    .join("\n");
}

function createProbeElements(
  wrapper: HTMLElement,
  names: ReturnType<typeof classNames>,
): ProbeElements {
  const background = document.createElement("span");
  const branch = document.createElement("span");
  const foreground = document.createElement("span");

  background.className = names.background;
  branch.className = names.branch;
  foreground.className = names.foreground;

  for (const element of [background, branch, foreground]) {
    element.textContent = "x";
  }

  wrapper.append(background, branch, foreground);

  return { background, branch, foreground };
}

function readProbes(probes: ProbeElements): ProbeRead {
  return {
    background: readComputedSRGB(probes.background),
    branch: readComputedSRGB(probes.branch),
    foreground: readComputedSRGB(probes.foreground),
  };
}

function unavailableStates(
  snapshot: PaletteSnapshot,
): Readonly<Record<State, CSSStateResult>> {
  const make = (state: State): CSSStateResult => ({
    status: "unsupported",

    state,

    selectionState: foregroundState(state, snapshot.configuration.textPolicy),

    serialized: [],
  });

  return {
    default: make("default"),
    hover: make("hover"),
    active: make("active"),
  };
}

/**
 * Batch CSS execution of an accepted palette snapshot.
 *
 * Uses shared parameterized rules and the same interpretation
 * as the single-scene runtime.
 *
 * Does not call executeExperiment() for each row.
 * Does not substitute JS-composed colors.
 */
export async function evaluatePalette(
  input: PaletteSnapshot,
  options: EvaluatePaletteOptions,
): Promise<EvaluatedPalette> {
  assertActive(options.signal);

  /*
   * Capture and validate before the first asynchronous boundary.
   * The caller cannot change this run's inputs through live drafts.
   */
  const snapshot = createPaletteSnapshot(
    copyConfiguration(input.configuration),
    input.colors,
  );

  const plans = columnPlans(snapshot);

  const prefix = `tcl-palette-run-${++nextPaletteExecutionId}`;

  const styleElement = document.createElement("style");
  styleElement.textContent = createRules(snapshot, plans, prefix);

  const hostElement = document.createElement("div");
  hostElement.setAttribute("aria-hidden", "true");
  hostElement.setAttribute("translate", "no");

  hostElement.style.position = "absolute";
  hostElement.style.left = "-100000px";
  hostElement.style.top = "0";
  hostElement.style.visibility = "hidden";
  hostElement.style.pointerEvents = "none";

  const rows: PaletteRowResult[] = [];

  try {
    document.head.append(styleElement);
    document.body.append(hostElement);

    options.onProgress?.({
      completed: 0,
      total: snapshot.colors.length,
    });

    await nextFrame();
    assertActive(options.signal);

    for (let start = 0; start < snapshot.colors.length; start += BATCH_SIZE) {
      assertActive(options.signal);

      const batch = snapshot.colors.slice(start, start + BATCH_SIZE);

      const fragment = document.createDocumentFragment();

      /*
       * Phase 1: create all elements and write all input values.
       */
      const pending: PendingRow[] = batch.map((entry) => {
        const rowElement = document.createElement("div");

        rowElement.style.setProperty(
          "--tcl-palette-base",
          toCSS(opaque(entry.input.color.channels)),
        );

        rowElement.style.setProperty(
          "--tcl-palette-alpha",
          String(entry.input.color.alpha),
        );

        rowElement.style.setProperty(
          "--tcl-palette-backdrop",
          toCSS(snapshot.configuration.scene.backdrop),
        );

        const columns: PendingColumn[] = [];

        for (const plan of plans) {
          if (!plan.supported) continue;

          const states = STATES.map((state) => {
            const names = classNames(prefix, plan.id, state);

            const pairs = SENTINELS.map((sentinel) => {
              const wrapper = document.createElement("div");
              wrapper.style.color = sentinel;

              rowElement.append(wrapper);

              return createProbeElements(wrapper, names);
            });

            return {
              state,
              first: pairs[0],
              second: pairs[1],
            };
          });

          columns.push({
            id: plan.id,
            states,
          });
        }

        fragment.append(rowElement);

        return {
          colorId: entry.id,
          columns,
        };
      });

      hostElement.append(fragment);

      /*
       * Phase 2: only computed-style reads.
       */
      const observed = pending.map((row) => ({
        colorId: row.colorId,

        columns: row.columns.map(
          (column): ObservedColumn => ({
            id: column.id,

            states: column.states.map((state) => ({
              state: state.state,
              first: readProbes(state.first),
              second: readProbes(state.second),
            })),
          }),
        ),
      }));

      /*
       * Phase 3: interpret observations and calculate metrics.
       */
      for (const row of observed) {
        const columns: PaletteRowResult["columns"] = {};

        for (const plan of plans) {
          if (!plan.supported) {
            columns[plan.id] = unavailableStates(snapshot);
            continue;
          }

          const column = row.columns.find((item) => item.id === plan.id)!;

          const states = {} as Record<State, CSSStateResult>;

          for (const observation of column.states) {
            states[observation.state] = interpretCSSState(
              {
                state: observation.state,

                selectionState: foregroundState(
                  observation.state,
                  snapshot.configuration.textPolicy,
                ),
              },
              observation,
            );
          }

          columns[plan.id] = states;
        }

        rows.push({
          colorId: row.colorId,
          columns,
        });
      }

      hostElement.replaceChildren();

      options.onProgress?.({
        completed: rows.length,
        total: snapshot.colors.length,
      });

      await nextFrame();
    }

    assertActive(options.signal);

    return {
      version: 1,
      runtime: "tcl-palette-css",
      runtimeVersion: 1,

      snapshot,

      columns: plans.map(({ id }) => ({ id })),
      rows,

      environment: {
        userAgent: navigator.userAgent,
      },
    };
  } finally {
    hostElement.remove();
    styleElement.remove();
  }
}
