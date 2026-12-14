import type {
  ColumnId,
  ExecutedColumn,
  ExecutedExperiment,
} from "../../browser/color-execution/execute-experiment";

import type {
  SampleContent,
  SampleGeometry,
  SampleKind,
} from "../../domain/experiment/presentation";

import type { Typography } from "../../domain/typography/typography";

import type { State } from "../../domain/scene/scene";

import { ExperimentSample } from "../../ui/experiment-sample/experiment-sample";

import type { SampleInspection } from "../../ui/experiment-sample/experiment-sample";

import type { FontBinding } from "../../browser/fonts/font-binding";

export interface ComparisonLabels {
  region: string;

  native: string;
  current: string;
  pinned: string;

  defaultState: string;
  hoverState: string;
  activeState: string;

  lightBranch: string;
  darkBranch: string;

  foreground: string;
  background: string;

  below: string;
  above: string;

  selectedFromDefault: string;
  selectedFromVisibleState: string;

  unsupported: string;
  invalidResult: string;
  unparsed: string;
  outsideDomain: string;
  forcedColors: string;
  visibleMismatch: string;
  notReady: string;

  sameBranch: string;
  differentBranch: string;
  incomplete: string;
}

export interface ComparisonValue {
  readonly experiment: ExecutedExperiment;

  readonly kind: SampleKind;
  readonly content: SampleContent;
  readonly geometry: SampleGeometry;
  readonly typography: Typography;
  readonly fontBinding?: FontBinding;

  /**
   * Explicit state selected by the user.
   * Used outside transient pointer/keyboard interaction.
   */
  readonly state: State;

  /**
   * Applies only to button samples.
   */
  readonly interactiveStates: boolean;

  readonly labels: ComparisonLabels;
}

interface ColumnView {
  readonly heading: HTMLHeadingElement;
  readonly sample: ExperimentSample;

  readonly information: HTMLDivElement;

  readonly branch: HTMLDivElement;
  readonly foreground: HTMLElement;
  readonly background: HTMLElement;
  readonly metric: HTMLDivElement;
  readonly policy: HTMLDivElement;
  readonly error: HTMLParagraphElement;
}

function createColumn(): ColumnView {
  const heading = document.createElement("h3");
  heading.className = "tcl-experiment-comparison__heading";

  const sample = new ExperimentSample();

  const information = document.createElement("div");
  information.className = "tcl-experiment-comparison__information";

  const branch = document.createElement("div");

  const foreground = document.createElement("code");
  foreground.className = "tcl-experiment-comparison__color";
  foreground.setAttribute("translate", "no");

  const background = document.createElement("code");
  background.className = "tcl-experiment-comparison__color";
  background.setAttribute("translate", "no");

  const metric = document.createElement("div");
  metric.className = "tcl-experiment-comparison__metric";

  const policy = document.createElement("div");
  policy.className = "tcl-experiment-comparison__policy";

  const error = document.createElement("p");
  error.className = "tcl-experiment-comparison__error";
  error.hidden = true;

  information.append(branch, foreground, background, metric, policy, error);

  return {
    heading,
    sample,
    information,
    branch,
    foreground,
    background,
    metric,
    policy,
    error,
  };
}

export class ExperimentComparison extends HTMLElement {
  private initialized = false;
  private listeners: AbortController | null = null;

  private currentValue: ComparisonValue | null = null;

  private readonly viewportElement = document.createElement("div");
  private readonly content = document.createElement("div");

  private readonly headings = document.createElement("div");
  private readonly scenes = document.createElement("div");
  private readonly information = document.createElement("div");

  private readonly summary = document.createElement("p");

  private readonly columns = new Map<ColumnId, ColumnView>();

  private pointerInside = false;
  private pointerPressed = false;
  private keyboardPressed = false;

  private effectiveState: State = "default";

  set value(value: ComparisonValue) {
    this.currentValue = value;

    /*
     * Do not retain a transient press across new experiment data
     * or disabling interactive behavior.
     */
    this.pointerPressed = false;
    this.keyboardPressed = false;

    if (!this.canInteract()) {
      this.pointerInside = false;
    }

    if (this.isConnected) {
      this.update();
    }
  }

  connectedCallback(): void {
    this.initialize();
    this.bindEvents();

    if (this.currentValue) {
      this.update();
    }
  }

  disconnectedCallback(): void {
    this.listeners?.abort();
    this.listeners = null;

    this.clearInteraction();

    for (const view of this.columns.values()) {
      view.sample.dispose();
      view.heading.remove();
      view.information.remove();
    }

    this.columns.clear();
  }

  private initialize(): void {
    if (this.initialized) return;

    this.classList.add("tcl-experiment-comparison");

    this.viewportElement.className = "tcl-experiment-comparison__scroll";
    this.viewportElement.tabIndex = 0;
    this.viewportElement.setAttribute("role", "region");

    this.content.className = "tcl-experiment-comparison__content";

    this.headings.className = "tcl-experiment-comparison__headings";

    this.scenes.className = "tcl-experiment-comparison__scenes";

    this.information.className = "tcl-experiment-comparison__information-row";

    this.summary.className = "tcl-experiment-comparison__summary";

    /*
     * No automatic live announcement on each pointer movement.
     * Essential failures remain visible in information blocks.
     */
    this.content.append(this.headings, this.scenes, this.information);

    this.viewportElement.append(this.content);
    this.append(this.viewportElement, this.summary);

    this.initialized = true;
  }

  private bindEvents(): void {
    this.listeners?.abort();
    this.listeners = new AbortController();

    const { signal } = this.listeners;

    this.scenes.addEventListener(
      "pointerenter",
      (event) => {
        if (!this.canInteract() || event.pointerType === "touch") {
          return;
        }

        this.pointerInside = true;
        this.updateState();
      },
      { signal },
    );

    this.scenes.addEventListener(
      "pointerleave",
      () => {
        this.pointerInside = false;
        this.pointerPressed = false;
        this.updateState();
      },
      { signal },
    );

    this.scenes.addEventListener(
      "pointerdown",
      (event) => {
        if (!this.canInteract() || !event.isPrimary || event.button !== 0) {
          return;
        }

        this.pointerPressed = true;

        if (event.pointerType !== "touch") {
          this.pointerInside = true;
        }

        /*
         * No preventDefault(): native focus behavior remains.
         * The row is not turned into an extra button.
         */
        this.updateState();
      },
      { signal },
    );

    window.addEventListener(
      "pointerup",
      () => {
        if (!this.pointerPressed) return;

        this.pointerPressed = false;
        this.updateState();
      },
      { signal },
    );

    window.addEventListener(
      "pointercancel",
      () => {
        if (!this.pointerPressed) return;

        this.pointerPressed = false;
        this.updateState();
      },
      { signal },
    );

    this.scenes.addEventListener(
      "keydown",
      (event) => {
        if (
          !this.canInteract() ||
          !(event.target instanceof HTMLButtonElement) ||
          (event.key !== " " && event.key !== "Enter")
        ) {
          return;
        }

        this.keyboardPressed = true;
        this.updateState();
      },
      { signal },
    );

    this.scenes.addEventListener(
      "keyup",
      (event) => {
        if (event.key !== " " && event.key !== "Enter") {
          return;
        }

        if (!this.keyboardPressed) return;

        this.keyboardPressed = false;
        this.updateState();
      },
      { signal },
    );

    this.scenes.addEventListener(
      "focusout",
      () => {
        if (!this.keyboardPressed) return;

        this.keyboardPressed = false;
        this.updateState();
      },
      { signal },
    );

    window.addEventListener(
      "blur",
      () => {
        this.clearInteraction();
        this.updateState();
      },
      { signal },
    );

    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.visibilityState !== "hidden") return;

        this.clearInteraction();
        this.updateState();
      },
      { signal },
    );
  }

  private clearInteraction(): void {
    this.pointerInside = false;
    this.pointerPressed = false;
    this.keyboardPressed = false;
  }

  private canInteract(): boolean {
    return (
      this.currentValue?.kind === "button" &&
      this.currentValue.state === "default" &&
      this.currentValue.interactiveStates
    );
  }

  private selectedState(): State {
    if (this.canInteract()) {
      if (this.pointerPressed || this.keyboardPressed) {
        return "active";
      }

      if (this.pointerInside) {
        return "hover";
      }
    }

    return this.currentValue?.state ?? "default";
  }

  private columnTitle(id: ColumnId, labels: ComparisonLabels): string {
    return labels[id];
  }

  private stateTitle(state: State, labels: ComparisonLabels): string {
    switch (state) {
      case "default":
        return labels.defaultState;

      case "hover":
        return labels.hoverState;

      case "active":
        return labels.activeState;
    }
  }

  private arrange(
    parent: HTMLElement,
    child: HTMLElement,
    index: number,
  ): void {
    const current = parent.children.item(index);

    if (current !== child) {
      parent.insertBefore(child, current);
    }
  }

  private update(): void {
    const value = this.currentValue;
    if (!value) return;

    this.initialize();

    const activeIds = new Set(
      value.experiment.columns.map((column) => column.id),
    );

    for (const [id, view] of this.columns) {
      if (activeIds.has(id)) continue;

      view.sample.dispose();
      view.heading.remove();
      view.information.remove();

      this.columns.delete(id);
    }

    this.effectiveState = this.selectedState();

    /*
     * The whole experimental row, including column gaps,
     * uses the same opaque backdrop.
     *
     * Headings and metrics remain interface surfaces.
     */
    const sceneBackdrop =
      value.experiment.columns[0]?.scenarios.default.backdropColor;

    /*
     * Both rows use the same concrete scene backdrop.
     * Information cards keep their opaque interface surfaces.
     * Existing spacing remains unchanged.
     */
    for (const element of [this.scenes, this.information]) {
      if (sceneBackdrop) {
        element.style.backgroundColor = sceneBackdrop;
      } else {
        element.style.removeProperty("background-color");
      }
    }

    this.style.setProperty(
      "--experiment-column-count",
      String(value.experiment.columns.length),
    );

    /*
     * Scene width plus external surrounding space.
     * Every column receives the same width.
     */
    this.style.setProperty(
      "--experiment-column-size",
      `${value.geometry.sceneWidth}px`,
    );

    this.viewportElement.setAttribute("aria-label", value.labels.region);

    value.experiment.columns.forEach((column, index) => {
      let view = this.columns.get(column.id);

      if (!view) {
        view = createColumn();
        this.columns.set(column.id, view);
      }

      this.arrange(this.headings, view.heading, index);
      this.arrange(this.scenes, view.sample.element, index);
      this.arrange(this.information, view.information, index);

      view.heading.textContent = this.columnTitle(column.id, value.labels);

      view.sample.prepare({
        kind: value.kind,
        content: value.content,
        geometry: value.geometry,
        typography: value.typography,
        fontBinding: value.fontBinding,

        scenarios: column.scenarios,
        results: column.states,

        state: this.effectiveState,

        accessibleName:
          `${this.columnTitle(column.id, value.labels)}. ` +
          this.stateTitle(this.effectiveState, value.labels),
      });
    });

    this.inspectAndPresent();
  }

  private updateState(): void {
    const value = this.currentValue;

    if (!value || !this.isConnected) return;

    const next = this.selectedState();

    if (next === this.effectiveState) return;

    this.effectiveState = next;

    /*
     * Write all state changes first.
     */
    for (const view of this.columns.values()) {
      view.sample.setState(next);

      view.sample.element.setAttribute(
        "aria-label",
        `${this.titleForView(view)}. ` + this.stateTitle(next, value.labels),
      );
    }

    this.inspectAndPresent();
  }

  private titleForView(view: ColumnView): string {
    return view.heading.textContent ?? "";
  }

  private inspectionError(
    inspection: SampleInspection,
    labels: ComparisonLabels,
  ): string {
    switch (inspection.status) {
      case "forced-colors":
        return labels.forcedColors;

      case "unparsed":
        return labels.unparsed;

      case "outside-domain":
        return labels.outsideDomain;

      case "mismatch":
        return labels.visibleMismatch;

      case "not-ready":
        return labels.notReady;

      default:
        return labels.invalidResult;
    }
  }

  private executionError(
    column: ExecutedColumn,
    labels: ComparisonLabels,
  ): string {
    const result = column.states[this.effectiveState];

    if (result.status === "ok") return "";

    switch (result.status) {
      case "unsupported":
        return labels.unsupported;

      case "forced-colors":
        return labels.forcedColors;

      case "unparsed":
        return labels.unparsed;

      case "outside-domain":
        return labels.outsideDomain;

      default:
        return labels.invalidResult;
    }
  }

  private inspectAndPresent(): void {
    const value = this.currentValue;
    if (!value) return;

    /*
     * Read phase.
     */
    const inspected = value.experiment.columns.map((column) => {
      const view = this.columns.get(column.id)!;

      return {
        column,
        view,
        inspection: view.sample.inspect(),
      };
    });

    const successfulBranches: string[] = [];
    let unavailable = false;

    /*
     * Presentation phase.
     */
    for (const item of inspected) {
      const { column, view, inspection } = item;
      const result = column.states[this.effectiveState];

      view.sample.showInspection(inspection);

      const error =
        result.status !== "ok"
          ? this.executionError(column, value.labels)
          : inspection.status !== "matches"
            ? this.inspectionError(inspection, value.labels)
            : "";

      if (result.status !== "ok" || error !== "") {
        unavailable = true;

        view.branch.textContent = "";
        view.foreground.textContent = "";
        view.background.textContent = "";
        view.metric.textContent = "";
        view.policy.textContent = "";

        view.metric.removeAttribute("data-below");

        view.error.textContent = error || value.labels.invalidResult;

        view.error.hidden = false;

        continue;
      }

      view.error.hidden = true;
      view.error.textContent = "";

      successfulBranches.push(result.branch);

      view.branch.textContent =
        result.branch === "light"
          ? value.labels.lightBranch
          : value.labels.darkBranch;

      view.foreground.textContent = `${value.labels.foreground}: ${result.serialized}`;

      view.background.textContent =
        `${value.labels.background}: ` + result.observed.background;

      const ratio = result.metrics.wcag2.ratio;
      const below = ratio < 4.5;

      view.metric.textContent =
        `WCAG 2: ${ratio.toFixed(2)}:1 · ` +
        (below ? value.labels.below : value.labels.above);

      view.metric.dataset.below = String(below);

      view.policy.textContent =
        value.experiment.textPolicy === "preserve-default"
          ? value.labels.selectedFromDefault
          : value.labels.selectedFromVisibleState;
    }

    const comparison = unavailable
      ? value.labels.incomplete
      : new Set(successfulBranches).size > 1
        ? value.labels.differentBranch
        : value.labels.sameBranch;

    this.summary.textContent =
      `${this.stateTitle(this.effectiveState, value.labels)}. ` + comparison;
  }
}
