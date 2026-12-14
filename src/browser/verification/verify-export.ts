import { copyConfiguration } from "../../domain/experiment/configuration";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import { requireOpaque, toCSS } from "../../domain/colors/srgb";

import { STATES } from "../../domain/scene/scene";

import type { State } from "../../domain/scene/scene";

import { compileSceneCSS } from "../../exporters/css/scene-css";

import type { SceneCSS, SceneCSSMethod } from "../../exporters/css/scene-css";

import type { ColorClassExport } from "../../exporters/css/export-color-class";

import type { ColorFunctionsExport } from "../../exporters/css/export-color-functions";

import { parseComputedSRGB } from "../color-execution/read-color";

export type VerifiableExport = ColorClassExport | ColorFunctionsExport;

export interface ExportStateCheck {
  readonly state: State;

  readonly status:
    | "matches"
    | "reference-unavailable"
    | "invalid-output"
    | "differs";

  readonly expectedBackground: string;
  readonly actualBackgrounds: readonly string[];

  readonly expectedForeground: string;
  readonly actualForegrounds: readonly string[];

  /**
   * Comparison of serialized computed background values
   * in the same browser, not a pixel comparison.
   */
  readonly backgroundMatches: boolean;

  readonly foregroundMatches: boolean;

  /**
   * Maximum observed encoded-sRGB channel difference.
   * Null when foreground output could not be read.
   */
  readonly foregroundMaxChannelDifference: number | null;
}

export interface ExportVerificationReport {
  readonly version: 1;

  readonly format: VerifiableExport["format"];
  readonly source: VerifiableExport["source"];
  readonly generatorVersion: number;

  readonly environment: {
    readonly userAgent: string;
  };

  readonly status: "completed" | "forced-colors";

  readonly checks: readonly ExportStateCheck[];
}

interface Probe {
  readonly component: HTMLElement;
}

interface PreparedCheck {
  readonly state: State;
  readonly scenario: SceneCSS;

  readonly reference: Probe;
  readonly actual: readonly Probe[];
}

interface ComputedPair {
  readonly background: string;
  readonly foreground: string;
}

const SENTINELS = [
  "color(srgb 0.11 0.23 0.37)",
  "color(srgb 0.73 0.41 0.19)",
] as const;

function assertActive(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new DOMException("Export verification aborted", "AbortError");
  }
}

function selectedMethod(
  configuration: ExperimentConfiguration,
  artifact: VerifiableExport,
): SceneCSSMethod {
  if (artifact.source === "native") {
    return { kind: "native" };
  }

  const variant =
    artifact.source === "current"
      ? configuration.current
      : configuration.pinned;

  if (variant === null) {
    throw new Error("missing-pinned-variant");
  }

  return {
    kind: "weighted",
    model: variant.model,
    paints: variant.paints,
  };
}

function waitForFrame(
  frame: HTMLIFrameElement,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = (): void => {
      clearTimeout(timeout);
      frame.removeEventListener("load", loaded);
      signal.removeEventListener("abort", aborted);
    };

    const loaded = (): void => {
      cleanup();
      resolve();
    };

    const aborted = (): void => {
      cleanup();

      reject(new DOMException("Export verification aborted", "AbortError"));
    };

    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("verification-frame-timeout"));
    }, 5000);

    frame.addEventListener("load", loaded, { once: true });
    signal.addEventListener("abort", aborted, { once: true });

    if (signal.aborted) {
      aborted();
    }
  });
}

function addStyle(document: Document, css: string): void {
  const style = document.createElement("style");
  style.textContent = css;

  document.head.append(style);
}

function createProbe(
  document: Document,
  parent: HTMLElement,
  configuration: ExperimentConfiguration,
  inheritedColor: string,
  className: string,
): Probe {
  const wrapper = document.createElement("div");

  wrapper.className = className;
  wrapper.style.color = inheritedColor;

  let component: HTMLElement;

  if (configuration.presentation.kind === "button") {
    const button = document.createElement("button");
    button.type = "button";
    component = button;
  } else if (configuration.presentation.kind === "tag") {
    component = document.createElement("span");
  } else {
    component = document.createElement("div");
  }

  component.textContent = "Aa 0123";

  wrapper.append(component);
  parent.append(wrapper);

  return { component };
}

function readPair(window: Window, probe: Probe): ComputedPair {
  const computed = window.getComputedStyle(probe.component);

  return {
    background: computed.backgroundColor,
    foreground: computed.color,
  };
}

function maxDifference(
  expected: readonly number[],
  actual: readonly number[],
): number {
  return Math.max(
    ...expected.map((value, index) => Math.abs(value - actual[index])),
  );
}

function interpret(
  state: State,
  reference: ComputedPair,
  actual: readonly ComputedPair[],
): ExportStateCheck {
  const expectedForeground = parseComputedSRGB(reference.foreground);

  const actualForegrounds = actual.map((pair) =>
    parseComputedSRGB(pair.foreground),
  );

  const backgroundMatches = actual.every(
    (pair) => pair.background === reference.background,
  );

  const base = {
    state,

    expectedBackground: reference.background,
    actualBackgrounds: actual.map((pair) => pair.background),

    expectedForeground: reference.foreground,
    actualForegrounds: actual.map((pair) => pair.foreground),

    backgroundMatches,
  };

  if (expectedForeground.status !== "ok") {
    return {
      ...base,
      status: "reference-unavailable",
      foregroundMatches: false,
      foregroundMaxChannelDifference: null,
    };
  }

  const readable = actualForegrounds.flatMap((result) =>
    result.status === "ok" ? [result] : [],
  );

  if (readable.length !== actualForegrounds.length) {
    return {
      ...base,
      status: "invalid-output",
      foregroundMatches: false,
      foregroundMaxChannelDifference: null,
    };
  }

  const difference = Math.max(
    ...readable.map((result) =>
      maxDifference(expectedForeground.color.channels, result.color.channels),
    ),
  );

  /*
   * No tolerance changes the result.
   * Report the observed difference separately.
   */
  const foregroundMatches = difference === 0;

  return {
    ...base,

    status: backgroundMatches && foregroundMatches ? "matches" : "differs",

    foregroundMatches,
    foregroundMaxChannelDifference: difference,
  };
}

/**
 * Executes the supplied export in a separate document.
 *
 * This validates the exported integration:
 * @supports, selectors, custom properties, function definitions,
 * arguments and state routing.
 *
 * It compares against the concrete scenario from the same compiler.
 * Therefore it is not independent proof of the underlying math.
 */
export async function verifyExport(
  artifact: VerifiableExport,
  configuration: ExperimentConfiguration,
  signal: AbortSignal,
): Promise<ExportVerificationReport> {
  assertActive(signal);

  const snapshot = copyConfiguration(configuration);
  const capturedArtifact = structuredClone(artifact);

  const reportBase = {
    version: 1 as const,

    format: capturedArtifact.format,
    source: capturedArtifact.source,
    generatorVersion: capturedArtifact.generatorVersion,

    environment: {
      userAgent: navigator.userAgent,
    },
  };

  if (matchMedia("(forced-colors: active)").matches) {
    return {
      ...reportBase,
      status: "forced-colors",
      checks: [],
    };
  }

  const method = selectedMethod(snapshot, capturedArtifact);

  const frame = document.createElement("iframe");

  frame.title = "CSS export verification";
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;

  /*
   * Same-origin access is needed to inspect computed styles.
   * Scripts, forms and navigation permissions are not granted.
   *
   * Only application-generated CSS is accepted by this API.
   * This is not an arbitrary CSS-file importer.
   */
  frame.setAttribute("sandbox", "allow-same-origin");

  frame.style.position = "absolute";
  frame.style.left = "-100000px";
  frame.style.top = "0";
  frame.style.width = "1000px";
  frame.style.height = "600px";
  frame.style.visibility = "hidden";
  frame.style.pointerEvents = "none";

  try {
    const loaded = waitForFrame(frame, signal);

    frame.src = "about:blank";
    document.body.append(frame);

    await loaded;
    assertActive(signal);

    const frameDocument = frame.contentDocument;
    const frameWindow = frame.contentWindow;

    if (!frameDocument || !frameWindow) {
      throw new Error("verification-frame-unavailable");
    }

    /*
     * Install the actual artifact, not a replacement
     * reconstructed from configuration.
     */
    addStyle(frameDocument, capturedArtifact.css);

    const prepared: PreparedCheck[] = [];
    const referenceRules: string[] = [];

    const baseColor = toCSS(
      requireOpaque({
        ...snapshot.scene.background.color,
        alpha: 1,
      }),
    );

    const alpha = String(snapshot.scene.background.color.alpha);
    const backdrop = toCSS(snapshot.scene.backdrop);

    for (const state of STATES) {
      const scenario = compileSceneCSS(
        snapshot.scene,
        method,
        state,
        snapshot.textPolicy,
      );

      const referenceClass = `tcl-reference-${state}`;

      referenceRules.push(`
        .${referenceClass} {
          ${scenario.declarations}

          background-color: ${scenario.backgroundColor};
          color: ${scenario.foregroundColor};
        }
      `);

      const reference = createProbe(
        frameDocument,
        frameDocument.body,
        snapshot,
        SENTINELS[0],
        "",
      );

      reference.component.className = referenceClass;

      const actual = SENTINELS.map((sentinel) => {
        const probe = createProbe(
          frameDocument,
          frameDocument.body,
          snapshot,
          sentinel,
          capturedArtifact.format === "css-color-class" ? "tcl-backdrop" : "",
        );

        if (capturedArtifact.format === "css-color-class") {
          probe.component.className = "tcl-component";

          /*
           * Explicit state prevents accidental native :hover
           * from changing test conditions.
           */
          probe.component.dataset.tclState = state;
        } else {
          const names = capturedArtifact.functions[state];

          probe.component.style.backgroundColor = `${names.background}(${baseColor}, ${alpha}, ${backdrop})`;

          probe.component.style.color = `${names.foreground}(${baseColor}, ${alpha}, ${backdrop})`;
        }

        return probe;
      });

      prepared.push({
        state,
        scenario,
        reference,
        actual,
      });
    }

    addStyle(frameDocument, referenceRules.join("\n"));

    assertActive(signal);

    /*
     * All DOM writes precede computed-style reads.
     */
    const observations = prepared.map((entry) => ({
      entry,
      reference: readPair(frameWindow, entry.reference),
      actual: entry.actual.map((probe) => readPair(frameWindow, probe)),
    }));

    assertActive(signal);

    if (matchMedia("(forced-colors: active)").matches) {
      return {
        ...reportBase,
        status: "forced-colors",
        checks: [],
      };
    }

    return {
      ...reportBase,
      status: "completed",

      checks: observations.map((observation) => {
        const supported = observation.entry.scenario.supportsConditions.every(
          (condition) => CSS.supports(condition),
        );

        const interpreted = interpret(
          observation.entry.state,
          observation.reference,
          observation.actual,
        );

        return supported
          ? interpreted
          : {
              ...interpreted,
              status: "reference-unavailable" as const,
            };
      }),
    };
  } finally {
    frame.remove();
  }
}
