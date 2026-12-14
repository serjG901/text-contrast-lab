import { ExperimentSample } from "../../ui/experiment-sample/experiment-sample";

import type { SampleInspection } from "../../ui/experiment-sample/experiment-sample";

import type {
  SampleContent,
  SampleGeometry,
  SampleKind,
} from "../../domain/experiment/presentation";

import type { Typography } from "../../domain/typography/typography";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import type { State } from "../../domain/scene/scene";

import type { FontBinding } from "../../browser/fonts/font-binding";

import type { CSSStateResult } from "../../browser/color-execution/scene-runtime";

import type { PaletteColumnId } from "../../browser/palette/evaluate-palette";

import type { PaletteRowPresentation } from "../../browser/palette/palette-row-presentation";

import type { ComparisonLabels } from "../experiment-comparison/experiment-comparison";

export interface PaletteResultRowLabels {
  readonly comparison: ComparisonLabels;

  readonly unnamed: string;
  readonly sourceColor: string;
  readonly tokenPath: string;
  readonly reference: string;

  readonly takeForSample: string;
}

export interface PaletteResultRowValue {
  readonly row: PaletteRowPresentation;

  readonly kind: SampleKind;
  readonly content: SampleContent;
  readonly geometry: SampleGeometry;
  readonly typography: Typography;

  readonly fontBinding?: FontBinding;

  readonly textPolicy: ExperimentConfiguration["textPolicy"];

  readonly state: State;
  readonly labels: PaletteResultRowLabels;
}

export interface PaletteCellInspection {
  readonly id: PaletteColumnId;
  readonly inspection: SampleInspection;
}

interface CellView {
  readonly rootElement: HTMLDivElement;

  readonly sample: ExperimentSample;

  readonly informationElement: HTMLDivElement;
  readonly branchElement: HTMLDivElement;
  readonly foregroundElement: HTMLElement;
  readonly backgroundElement: HTMLElement;
  readonly metricElement: HTMLDivElement;
  readonly policyElement: HTMLDivElement;
  readonly errorElement: HTMLParagraphElement;
}

function createCell(): CellView {
  const rootElement = document.createElement("div");
  rootElement.classList.add("tcl-palette-result-row__cell");

  const sample = new ExperimentSample();

  const informationElement = document.createElement("div");
  informationElement.classList.add("tcl-palette-result-row__information");

  const branchElement = document.createElement("div");

  const foregroundElement = document.createElement("code");
  foregroundElement.setAttribute("translate", "no");

  const backgroundElement = document.createElement("code");
  backgroundElement.setAttribute("translate", "no");

  const metricElement = document.createElement("div");

  const policyElement = document.createElement("div");
  policyElement.classList.add("tcl-palette-result-row__policy");

  const errorElement = document.createElement("p");
  errorElement.classList.add("tcl-palette-result-row__error");
  errorElement.hidden = true;

  informationElement.append(
    branchElement,
    foregroundElement,
    backgroundElement,
    metricElement,
    policyElement,
    errorElement,
  );

  rootElement.append(informationElement);

  return {
    rootElement,
    sample,
    informationElement,
    branchElement,
    foregroundElement,
    backgroundElement,
    metricElement,
    policyElement,
    errorElement,
  };
}

function arrange(parent: HTMLElement, child: HTMLElement, index: number): void {
  const current = parent.children.item(index);

  if (current !== child) {
    parent.insertBefore(child, current);
  }
}

function stateTitle(state: State, labels: ComparisonLabels): string {
  switch (state) {
    case "default":
      return labels.defaultState;

    case "hover":
      return labels.hoverState;

    case "active":
      return labels.activeState;
  }
}

function executionError(
  result: CSSStateResult,
  labels: ComparisonLabels,
): string {
  switch (result.status) {
    case "ok":
      return "";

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

function inspectionError(
  inspection: SampleInspection,
  labels: ComparisonLabels,
): string {
  switch (inspection.status) {
    case "matches":
      return "";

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

/**
 * One displayed palette row.
 *
 * Uses the existing ExperimentSample for actual scene rendering.
 * Does not evaluate colors, filter results or choose conditions.
 *
 * Shared column headings and row interaction belong to the owner.
 * Pointer/keyboard interaction must target scenesElement only,
 * not metrics, identity or other controls.
 */
export class PaletteResultRow {
  readonly element = document.createElement("div");

  readonly scenesElement = document.createElement("div");

  private readonly informationRowElement = document.createElement("div");

  private readonly identityElement = document.createElement("div");

  private readonly nameElement = document.createElement("span");

  private readonly referenceElement = document.createElement("span");

  private readonly sourceElement = document.createElement("div");
  private readonly sourceLabelElement = document.createElement("span");

  private readonly sourceValueElement = document.createElement("code");

  private readonly pathElement = document.createElement("div");
  private readonly pathLabelElement = document.createElement("span");

  private readonly pathValueElement = document.createElement("code");

  private readonly summaryElement = document.createElement("p");

  private readonly actionsElement = document.createElement("div");

  private readonly takeButtonElement = document.createElement("button");

  private readonly events = new AbortController();

  private readonly cells = new Map<PaletteColumnId, CellView>();

  private currentValue: PaletteResultRowValue | null = null;
  private currentState: State = "default";

  private disposed = false;

  constructor() {
    this.element.classList.add("tcl-palette-result-row");

    this.scenesElement.classList.add("tcl-palette-result-row__scenes");

    this.informationRowElement.classList.add(
      "tcl-palette-result-row__information-row",
    );

    this.identityElement.classList.add("tcl-palette-result-row__identity");

    this.nameElement.classList.add("tcl-palette-result-row__name");
    this.nameElement.dir = "auto";
    this.nameElement.setAttribute("translate", "no");

    this.referenceElement.classList.add("tcl-palette-result-row__reference");

    for (const element of [this.sourceValueElement, this.pathValueElement]) {
      element.dir = "auto";
      element.setAttribute("translate", "no");
    }

    this.sourceElement.append(
      this.sourceLabelElement,
      document.createTextNode(" "),
      this.sourceValueElement,
    );

    this.pathElement.append(
      this.pathLabelElement,
      document.createTextNode(" "),
      this.pathValueElement,
    );

    this.summaryElement.classList.add("tcl-palette-result-row__summary");

    /*
     * No live-region: changing a viewed state or moving a pointer
     * must not repeatedly announce every row's metrics.
     */
    this.actionsElement.classList.add("tcl-palette-result-row__actions");

    this.takeButtonElement.type = "button";
    this.takeButtonElement.classList.add("button");

    this.actionsElement.append(this.takeButtonElement);

    this.identityElement.append(
      this.nameElement,
      this.referenceElement,
      this.sourceElement,
      this.pathElement,
      this.summaryElement,
      this.actionsElement,
    );

    this.takeButtonElement.addEventListener(
      "click",
      () => {
        const value = this.currentValue;

        if (!value || this.disposed) return;

        /*
         * Internal request only.
         * The results owner supplies the applied snapshot and
         * explicitly selected viewing state, not transient hover.
         */
        this.element.dispatchEvent(
          new CustomEvent<{ readonly colorId: string }>(
            "palette-row-take-request",
            {
              bubbles: true,

              detail: {
                colorId: value.row.color.id,
              },
            },
          ),
        );
      },
      { signal: this.events.signal },
    );

    this.element.append(
      this.scenesElement,
      this.informationRowElement,
      this.identityElement,
    );
  }

  /**
   * Write phase.
   *
   * The owner prepares all displayed rows before inspection.
   * Existing sample nodes are retained when column identities match.
   */
  prepare(value: PaletteResultRowValue): void {
    this.assertActive();

    this.currentValue = value;
    this.currentState = value.state;

    this.element.dataset.colorId = value.row.color.id;

    const activeIds = new Set(value.row.columns.map((column) => column.id));

    for (const [id, cell] of this.cells) {
      if (activeIds.has(id)) continue;

      cell.sample.dispose();
      cell.rootElement.remove();

      this.cells.delete(id);
    }

    const backdrop = value.row.columns[0]?.scenarios.default.backdropColor;

    /*
     * Use the applied snapshot's backdrop, not the current
     * single-sample backdrop.
     *
     * Information cards retain their interface surfaces.
     * Existing spacing remains unchanged.
     */
    for (const element of [this.scenesElement, this.informationRowElement]) {
      if (backdrop) {
        element.style.backgroundColor = backdrop;
      } else {
        element.style.removeProperty("background-color");
      }
    }

    value.row.columns.forEach((column, index) => {
      let cell = this.cells.get(column.id);

      if (!cell) {
        cell = createCell();
        this.cells.set(column.id, cell);
      }

      arrange(this.scenesElement, cell.sample.element, index);

      arrange(this.informationRowElement, cell.rootElement, index);

      cell.sample.prepare({
        kind: value.kind,
        content: value.content,
        geometry: value.geometry,
        typography: value.typography,
        fontBinding: value.fontBinding,

        scenarios: column.scenarios,
        results: column.results,

        state: this.currentState,

        accessibleName: this.sampleAccessibleName(column.id),
      });
    });

    this.renderIdentity();
  }

  /**
   * Write phase for transient or explicit state changes.
   *
   * Does not reconstruct samples or information nodes.
   */
  setState(state: State): void {
    this.assertActive();

    this.currentState = state;

    for (const [id, cell] of this.cells) {
      cell.sample.setState(state);

      cell.sample.element.setAttribute(
        "aria-label",
        this.sampleAccessibleName(id),
      );
    }
  }

  /**
   * Read phase only.
   *
   * The owner can collect these observations for all visible rows
   * before calling presentInspections().
   */
  inspect(): readonly PaletteCellInspection[] {
    this.assertActive();

    const value = this.currentValue;

    if (!value) return [];

    return value.row.columns.map((column) => ({
      id: column.id,
      inspection: this.cells.get(column.id)!.sample.inspect(),
    }));
  }

  /**
   * Presentation phase.
   *
   * Metrics are shown only when batch execution succeeded and
   * visible sample inspection matches its observed colors.
   *
   * This does not rewrite full-palette statistics.
   */
  presentInspections(inspections: readonly PaletteCellInspection[]): void {
    this.assertActive();

    const value = this.currentValue;
    if (!value) return;

    const labels = value.labels.comparison;
    const branches: string[] = [];

    let incomplete = false;

    for (const column of value.row.columns) {
      const cell = this.cells.get(column.id)!;

      const inspection = inspections.find(
        (item) => item.id === column.id,
      )?.inspection;

      if (!inspection || inspection.state !== this.currentState) {
        incomplete = true;
        this.clearCell(cell, labels.notReady);
        continue;
      }

      const result = column.results[this.currentState];

      cell.sample.showInspection(inspection);

      const error =
        result.status !== "ok"
          ? executionError(result, labels)
          : inspectionError(inspection, labels);

      if (result.status !== "ok" || inspection.status !== "matches") {
        incomplete = true;

        this.clearCell(cell, error || labels.invalidResult);

        continue;
      }

      cell.errorElement.hidden = true;
      cell.errorElement.textContent = "";

      branches.push(result.branch);

      cell.branchElement.textContent =
        result.branch === "light" ? labels.lightBranch : labels.darkBranch;

      cell.foregroundElement.textContent = `${labels.foreground}: ${result.serialized}`;

      cell.backgroundElement.textContent = `${labels.background}: ${result.observed.background}`;

      const ratio = result.metrics.wcag2.ratio;
      const below = ratio < 4.5;

      cell.metricElement.textContent =
        `WCAG 2: ${ratio.toFixed(2)}:1 · ` +
        (below ? labels.below : labels.above);

      cell.metricElement.dataset.below = String(below);

      cell.policyElement.textContent =
        value.textPolicy === "preserve-default"
          ? labels.selectedFromDefault
          : labels.selectedFromVisibleState;
    }

    const comparison =
      incomplete || branches.length === 0
        ? labels.incomplete
        : new Set(branches).size > 1
          ? labels.differentBranch
          : labels.sameBranch;

    this.summaryElement.textContent = `${stateTitle(this.currentState, labels)}. ${comparison}`;
  }

  dispose(): void {
    if (this.disposed) return;

    this.events.abort();

    for (const cell of this.cells.values()) {
      cell.sample.dispose();
    }

    this.cells.clear();
    this.currentValue = null;

    this.element.remove();

    this.disposed = true;
  }

  private renderIdentity(): void {
    const value = this.currentValue;
    if (!value) return;

    const { color } = value.row;
    const labels = value.labels;

    this.takeButtonElement.textContent = labels.takeForSample;

    /*
     * The fallback is interface text, not user content.
     */
    const hasUserName = color.role !== "reference" && color.name.trim() !== "";

    this.nameElement.textContent =
      color.role === "reference"
        ? labels.reference
        : hasUserName
          ? color.name
          : labels.unnamed;

    this.nameElement.setAttribute("translate", hasUserName ? "no" : "yes");

    this.referenceElement.hidden = true;
    this.referenceElement.textContent = "";

    this.sourceLabelElement.textContent = `${labels.sourceColor}:`;

    this.sourceValueElement.textContent = color.input.notation;

    this.pathElement.hidden = color.path === undefined;

    this.pathLabelElement.textContent = `${labels.tokenPath}:`;

    /*
     * Do not join or truncate path segments.
     * The path is provenance, not an editable display name.
     */
    this.pathValueElement.textContent =
      color.path === undefined ? "" : JSON.stringify(color.path);
  }

  private sampleAccessibleName(id: PaletteColumnId): string {
    const value = this.currentValue;
    if (!value) return "";

    const labels = value.labels.comparison;

    const name = value.row.color.name.trim() || value.labels.unnamed;

    return [name, labels[id], stateTitle(this.currentState, labels)].join(". ");
  }

  private clearCell(cell: CellView, message: string): void {
    cell.branchElement.textContent = "";
    cell.foregroundElement.textContent = "";
    cell.backgroundElement.textContent = "";
    cell.metricElement.textContent = "";
    cell.policyElement.textContent = "";

    cell.metricElement.removeAttribute("data-below");

    cell.errorElement.textContent = message;
    cell.errorElement.hidden = false;
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Palette result row has been disposed");
    }
  }
}
