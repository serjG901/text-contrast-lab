import "./palette-application.css";

import { createPalette, PaletteError } from "../../domain/palette/palette";

import type {
  PaletteColor,
  PaletteDefinition,
} from "../../domain/palette/palette";

import {
  createPaletteSnapshot,
  paletteColorKey,
} from "../../domain/palette/palette-snapshot";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import type { FontBinding } from "../../browser/fonts/font-binding";

import type { EvaluatedPalette } from "../../browser/palette/evaluate-palette";

import { summarizePalette } from "../../browser/palette/palette-analysis";

import {
  PaletteResults,
  registerPaletteResults,
} from "../../components/palette-results";

import type { PaletteResultsLabels } from "../../components/palette-results";

import { StatusView } from "../../ui/status/status-view";

import type { StatusPresentation } from "../../ui/status/status";

import { PaletteSession } from "./palette-session";

import type { PaletteSessionState } from "./palette-session";

import { comparePaletteFreshness } from "./palette-freshness";

import { PaletteExport } from "../../components/palette-export";

import type { PaletteExportLabels } from "../../components/palette-export";

import type { PaletteDynamicExportLabels } from "../../components/palette-export/palette-dynamic-export";

export interface PaletteApplicationLabels {
  readonly apply: string;
  readonly cancel: string;

  readonly empty: string;
  readonly invalidDrafts: string;
  readonly forcedColors: string;

  /** {completed}, {total} */
  readonly running: string;

  /** {count}: unavailable column/state results in the full palette. */
  readonly completedWithUnavailable: string;

  readonly cancelled: string;
  readonly evaluationFailed: string;

  readonly tooManyColors: string;
  readonly invalidPalette: string;
  readonly preparationFailed: string;

  readonly snapshotShown: string;
  readonly sourceChanged: string;
  readonly colorConditionsChanged: string;
  readonly presentationChanged: string;
  readonly invalidCurrentDrafts: string;

  readonly snapshotScope: string;

  readonly results: PaletteResultsLabels;
  readonly export: PaletteExportLabels;
  readonly dynamicExport: PaletteDynamicExportLabels;
}

export interface PaletteApplicationContext {
  readonly configuration: ExperimentConfiguration;

  /**
   * All active R1 editor groups must have valid drafts
   * before another snapshot can be applied.
   */
  readonly draftsValid: boolean;

  readonly forcedColors: boolean;

  /**
   * Resource matched to configuration.presentation.typography.font.
   * Not serialized into a palette snapshot.
   */
  readonly fontBinding?: FontBinding;
}

type PreparationProblem =
  | "tooManyColors"
  | "invalidPalette"
  | "preparationFailed";

function formatProgress(
  template: string,
  completed: number,
  total: number,
): string {
  return template
    .replaceAll("{completed}", String(completed))
    .replaceAll("{total}", String(total));
}

/**
 * Explicit Apply/Cancel lifecycle and presentation boundary.
 *
 * Source drafts, applied results and current accepted experiment
 * conditions are separate data.
 *
 * Does not generate colors on ordinary editor changes.
 */
export class PaletteApplication {
  private disposed = false;

  private readonly events = new AbortController();
  private readonly session = new PaletteSession();

  private readonly unsubscribeSession: () => void;

  private labelsValue: PaletteApplicationLabels;

  private contextValue: PaletteApplicationContext | null = null;

  private definitionValue: PaletteDefinition | null = null;
  private definitionKey: string | null = null;

  /**
   * Most recent successfully prepared request.
   *
   * Used only for the session's expected color key.
   * This is not the source identity of the last applied result.
   */
  private preparedColors: readonly PaletteColor[] | null = null;
  private preparedDefinitionKey: string | null = null;

  /**
   * Source associated with the currently running request.
   * Captured before session.apply(), which notifies synchronously.
   */
  private runningSourceKey: string | null = null;

  /**
   * Source associated with the last successful result.
   * Failure/cancellation never replaces this identity.
   */
  private appliedSourceKey: string | null = null;

  private observedEvaluation: EvaluatedPalette | null = null;
  private unavailableCount = 0;

  private preparationProblem: PreparationProblem | null = null;

  private renderedEvaluation: EvaluatedPalette | null = null;
  private renderedLabels: PaletteResultsLabels | null = null;
  private renderedBinding: FontBinding | undefined;
  private renderedForcedColors: boolean | null = null;

  private readonly actionsElement = document.createElement("div");
  private readonly applyButtonElement = document.createElement("button");
  private readonly cancelButtonElement = document.createElement("button");

  private readonly statusElement = document.createElement("p");
  private readonly statusView = new StatusView(this.statusElement);

  private readonly differencesElement = document.createElement("p");
  private readonly differencesView = new StatusView(this.differencesElement);

  private readonly scopeElement = document.createElement("p");

  private readonly results: PaletteResults;

  private readonly exportHostElement = document.createElement("div");

  private readonly paletteExport: PaletteExport;

  constructor(
    private readonly controlsHostElement: HTMLElement,
    private readonly resultsHostElement: HTMLElement,
    labels: PaletteApplicationLabels,
  ) {
    this.labelsValue = structuredClone(labels);

    registerPaletteResults();

    this.results = document.createElement(
      "tcl-palette-results",
    ) as PaletteResults;

    this.paletteExport = new PaletteExport(
      this.labelsValue.export,
      this.labelsValue.dynamicExport,
    );

    this.initialize();
    this.bindEvents();

    this.unsubscribeSession = this.session.subscribe((state) => {
      this.observeAppliedResult(state);
      this.render(state);
    });

    this.render(this.session.getSnapshot());
  }

  set labels(value: PaletteApplicationLabels) {
    this.assertActive();

    this.labelsValue = structuredClone(value);

    this.paletteExport.labels = this.labelsValue.export;

    this.paletteExport.dynamicLabels = this.labelsValue.dynamicExport;

    this.render(this.session.getSnapshot());
  }

  /**
   * Updates accepted R1 conditions, validity and font availability.
   * Does not apply a new palette snapshot.
   */
  setContext(value: PaletteApplicationContext): void {
    this.assertActive();

    this.contextValue = value;

    this.updateExpectedKey();
    this.render(this.session.getSnapshot());
  }

  /**
   * Called on source-draft events.
   * No palette generation happens here.
   */
  setDefinition(value: PaletteDefinition | null): void {
    this.assertActive();

    this.definitionValue = value === null ? null : structuredClone(value);

    this.definitionKey =
      this.definitionValue === null
        ? null
        : JSON.stringify(this.definitionValue);

    this.preparationProblem = null;

    this.updateExpectedKey();
    this.render(this.session.getSnapshot());
  }

  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;

    this.events.abort();
    this.unsubscribeSession();
    this.session.dispose();

    this.paletteExport.dispose();
    this.exportHostElement.remove();

    this.results.dispose();

    this.statusView.dispose();
    this.differencesView.dispose();

    this.controlsHostElement.replaceChildren();
    this.controlsHostElement.classList.remove("tcl-palette-application");

    this.contextValue = null;
    this.definitionValue = null;
    this.preparedColors = null;

    this.observedEvaluation = null;
    this.renderedEvaluation = null;

    this.runningSourceKey = null;
    this.appliedSourceKey = null;
  }

  private initialize(): void {
    this.controlsHostElement.classList.add("tcl-palette-application");

    this.actionsElement.classList.add("actions");

    for (const element of [this.applyButtonElement, this.cancelButtonElement]) {
      element.type = "button";
      element.classList.add("button");
    }

    this.actionsElement.append(
      this.applyButtonElement,
      this.cancelButtonElement,
    );

    this.statusElement.classList.add("tcl-palette-application__status");

    this.statusElement.setAttribute("role", "status");
    this.statusElement.setAttribute("aria-atomic", "true");

    /*
     * Persistent snapshot differences, not another live-region.
     * Ordinary typing must not announce the entire explanation.
     */
    this.differencesElement.classList.add(
      "tcl-palette-application__differences",
    );

    this.scopeElement.classList.add("hint");

    this.controlsHostElement.append(
      this.actionsElement,
      this.statusElement,
      this.differencesElement,
      this.scopeElement,
    );

    this.exportHostElement.classList.add("tcl-palette-export-host");

    this.exportHostElement.append(this.paletteExport.element);

    this.resultsHostElement.append(this.results, this.exportHostElement);

    this.resultsHostElement.hidden = true;
  }

  private bindEvents(): void {
    const { signal } = this.events;

    this.applyButtonElement.addEventListener(
      "click",
      () => {
        void this.apply();
      },
      { signal },
    );

    this.cancelButtonElement.addEventListener(
      "click",
      () => {
        this.session.cancel();
      },
      { signal },
    );
  }

  private canApply(): boolean {
    return (
      this.contextValue !== null &&
      this.contextValue.draftsValid &&
      !this.contextValue.forcedColors &&
      this.definitionValue !== null
    );
  }

  private async apply(): Promise<void> {
    if (
      this.disposed ||
      !this.canApply() ||
      this.session.getSnapshot().operation.status === "running"
    ) {
      return;
    }

    const context = this.contextValue!;
    const definition = this.definitionValue!;
    const sourceKey = this.definitionKey!;

    this.preparationProblem = null;

    try {
      const colors = createPalette(definition);

      const snapshot = createPaletteSnapshot(context.configuration, colors);

      this.preparedColors = colors;
      this.preparedDefinitionKey = sourceKey;
      this.runningSourceKey = sourceKey;

      await this.session.apply(snapshot);
    } catch (error) {
      if (this.disposed) return;

      this.preparationProblem =
        error instanceof PaletteError
          ? error.code === "too-many-colors"
            ? "tooManyColors"
            : "invalidPalette"
          : "preparationFailed";

      if (!(error instanceof PaletteError)) {
        console.error("Preparing palette failed:", error);
      }
    }

    if (this.disposed) return;

    this.updateExpectedKey();
    this.render(this.session.getSnapshot());
  }

  /**
   * Called before rendering a session notification.
   *
   * Capture source identity and summary only when the successful
   * applied object actually changes, not on every progress update.
   */
  private observeAppliedResult(state: PaletteSessionState): void {
    const applied = state.applied;

    if (applied === this.observedEvaluation) return;

    this.observedEvaluation = applied;

    if (!applied) {
      this.appliedSourceKey = null;
      this.unavailableCount = 0;
      return;
    }

    this.appliedSourceKey = this.runningSourceKey;

    this.unavailableCount = (["default", "hover", "active"] as const).reduce(
      (total, stateName) => {
        const statistics = summarizePalette(applied, stateName);

        return (
          total +
          statistics.columns.reduce(
            (sum, column) => sum + column.unavailable,
            0,
          )
        );
      },
      0,
    );
  }

  private updateExpectedKey(): void {
    const context = this.contextValue;

    if (
      !context ||
      !context.draftsValid ||
      !this.definitionValue ||
      !this.preparedColors ||
      this.definitionKey !== this.preparedDefinitionKey
    ) {
      this.session.setExpectedColorKey(null);
      return;
    }

    this.session.setExpectedColorKey(
      paletteColorKey(context.configuration, this.preparedColors),
    );
  }

  private operationPresentation(
    state: PaletteSessionState,
  ): StatusPresentation | null {
    const labels = this.labelsValue;

    if (this.preparationProblem) {
      return {
        tone: "error",
        message: labels[this.preparationProblem],
      };
    }

    const operation = state.operation;

    switch (operation.status) {
      case "running":
        return {
          tone: "loading",

          message: formatProgress(
            labels.running,
            operation.progress.completed,
            operation.progress.total,
          ),
        };

      case "cancelled":
        return {
          tone: "neutral",
          message: labels.cancelled,
        };

      case "error":
        return {
          tone: operation.code === "forced-colors" ? "warning" : "error",

          message:
            operation.code === "forced-colors"
              ? labels.forcedColors
              : labels.evaluationFailed,
        };

      case "completed":
        /*
         * The displayed result already shows successful completion.
         * Retain only an actionable limitation, not a green banner.
         */
        return this.unavailableCount > 0
          ? {
              tone: "warning",

              message: labels.completedWithUnavailable.replaceAll(
                "{count}",
                String(this.unavailableCount),
              ),
            }
          : null;

      case "idle":
        return {
          tone: "neutral",
          message: labels.empty,
        };
    }
  }

  private differencesPresentation(
    state: PaletteSessionState,
  ): StatusPresentation | null {
    const applied = state.applied;
    const context = this.contextValue;

    if (!applied || !context || this.appliedSourceKey === null) {
      return null;
    }

    const differences = comparePaletteFreshness({
      snapshot: applied.snapshot,
      configuration: context.configuration,

      appliedSourceKey: this.appliedSourceKey,
      currentSourceKey: this.definitionKey,

      experimentDraftsValid: context.draftsValid,
    });

    const labels = this.labelsValue;
    const messages: string[] = [];

    if (differences.sourceChanged) {
      messages.push(labels.sourceChanged);
    }

    if (differences.colorConditionsChanged) {
      messages.push(labels.colorConditionsChanged);
    }

    if (differences.presentationChanged) {
      messages.push(labels.presentationChanged);
    }

    if (differences.invalidDrafts) {
      messages.push(labels.invalidCurrentDrafts);
    }

    if (messages.length === 0) return null;

    return {
      tone: "warning",

      message: [labels.snapshotShown, ...messages].join(" "),
    };
  }

  private bindingFor(evaluation: EvaluatedPalette): FontBinding | undefined {
    const context = this.contextValue;

    if (!context?.fontBinding) return undefined;

    const appliedFont =
      evaluation.snapshot.configuration.presentation.typography.font;

    const currentFont = context.configuration.presentation.typography.font;

    return JSON.stringify(appliedFont) === JSON.stringify(currentFont)
      ? context.fontBinding
      : undefined;
  }

  private render(state: PaletteSessionState): void {
    if (this.disposed) return;

    const labels = this.labelsValue;
    const context = this.contextValue;

    const running = state.operation.status === "running";

    this.applyButtonElement.textContent = labels.apply;
    this.cancelButtonElement.textContent = labels.cancel;

    this.applyButtonElement.disabled = running || !this.canApply();

    this.cancelButtonElement.hidden = !running;

    this.scopeElement.textContent = labels.snapshotScope;

    let presentation = this.operationPresentation(state);

    /*
     * Explain current forced-colors restrictions even when
     * an earlier successful result is retained.
     *
     * Do not replace an actual operation/preparation error.
     */
    if (
      !this.preparationProblem &&
      !running &&
      context?.forcedColors &&
      state.operation.status !== "error"
    ) {
      presentation = {
        tone: "warning",
        message: labels.forcedColors,
      };
    } else if (
      !this.preparationProblem &&
      state.operation.status === "idle" &&
      context &&
      (!context.draftsValid || this.definitionValue === null)
    ) {
      presentation = {
        tone: "neutral",
        message: labels.invalidDrafts,
      };
    }

    this.statusView.set(presentation);

    const differences = this.differencesPresentation(state);

    this.differencesElement.hidden = differences === null;
    this.differencesView.set(differences);

    const applied = state.applied;

    /*
     * The export source is always the full completed evaluation.
     * Passing the same object on progress/context updates does not
     * reset export keys, preferences or a prepared artifact.
     */
    this.paletteExport.setVerificationAllowed(
      !(context?.forcedColors ?? false),
    );

    this.paletteExport.setEvaluation(applied);

    this.resultsHostElement.hidden = applied === null;

    if (!applied) return;

    const binding = this.bindingFor(applied);
    const forcedColors = context?.forcedColors ?? false;

    if (
      this.renderedEvaluation === applied &&
      this.renderedLabels === labels.results &&
      this.renderedBinding === binding &&
      this.renderedForcedColors === forcedColors
    ) {
      return;
    }

    this.results.value = {
      evaluation: applied,
      labels: labels.results,
      fontBinding: binding,
    };

    this.renderedEvaluation = applied;
    this.renderedLabels = labels.results;
    this.renderedBinding = binding;
    this.renderedForcedColors = forcedColors;
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Palette application has been disposed");
    }
  }
}
