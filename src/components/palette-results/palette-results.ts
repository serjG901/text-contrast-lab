import {
  filterPaletteRows,
  paginatePalette,
  paletteAnalysisRows,
  PALETTE_PAGE_SIZES,
  summarizePalette,
} from "../../browser/palette/palette-analysis";

import type {
  PaletteAnalysisRow,
  PaletteDifferenceFilter,
} from "../../browser/palette/palette-analysis";

import type { EvaluatedPalette } from "../../browser/palette/evaluate-palette";

import { createPaletteRowPresentation } from "../../browser/palette/palette-row-presentation";

import {
  PALETTE_VIEWPORT_HEIGHT,
  paletteViewportHeightCSS,
  validPaletteViewportHeight,
} from "./viewport-height";

import type { State } from "../../domain/scene/scene";

import type { PaletteSnapshot } from "../../domain/palette/palette-snapshot";

import type { FontBinding } from "../../browser/fonts/font-binding";

import { PaletteResultRow } from "./palette-result-row";

import type {
  PaletteCellInspection,
  PaletteResultRowLabels,
} from "./palette-result-row";

export interface PaletteResultsLabels {
  readonly region: string;

  readonly state: string;
  readonly interactive: string;

  readonly query: string;
  readonly difference: string;

  readonly all: string;
  readonly branch: string;
  readonly foreground: string;
  readonly unavailable: string;

  readonly pageSize: string;

  readonly heightMode: string;
  readonly automaticHeight: string;
  readonly manualHeight: string;
  readonly heightPixels: string;
  readonly invalidHeight: string;

  readonly previous: string;
  readonly next: string;

  /** {from}, {to}, {filtered}, {total}, {page}, {pages} */
  readonly range: string;

  /**
   * {total}, {references}, {branch}, {foreground}, {incomplete}
   */
  readonly statistics: string;

  readonly noMatches: string;

  /**
   * Explains that the summary is based on the full batch result,
   * while visible samples are checked separately.
   */
  readonly statisticsScope: string;

  readonly row: PaletteResultRowLabels;
}

export interface PaletteResultsValue {
  readonly evaluation: EvaluatedPalette;
  readonly labels: PaletteResultsLabels;

  /**
   * Optional resource explicitly matched by the owner to
   * the applied snapshot's font description.
   *
   * Never pass an unrelated current font resource.
   */
  readonly fontBinding?: FontBinding;
}

export interface PaletteTakeRequest {
  /**
   * Applied snapshot that produced the displayed row.
   * Shared through a readonly contract; the receiver must not mutate it.
   */
  readonly snapshot: PaletteSnapshot;

  readonly colorId: string;

  /**
   * Explicit viewing selection, never transient hover/active.
   */
  readonly state: State;
}

interface RowView {
  readonly view: PaletteResultRow;
  readonly events: AbortController;

  pointerInside: boolean;
  pointerPressed: boolean;
  keyboardPressed: boolean;

  state: State;
}

function text(
  template: string,
  values: Readonly<Record<string, number>>,
): string {
  let result = template;

  for (const [key, value] of Object.entries(values)) {
    result = result.replaceAll(`{${key}}`, String(value));
  }

  return result;
}

function button(): HTMLButtonElement {
  const element = document.createElement("button");

  element.type = "button";
  element.classList.add("button");

  return element;
}

function field(caption: HTMLElement, control: HTMLElement): HTMLLabelElement {
  const root = document.createElement("label");
  root.classList.add("field");
  root.append(caption, control);
  return root;
}

function option(value: string): HTMLOptionElement {
  const element = document.createElement("option");
  element.value = value;
  return element;
}

/**
 * View of one completely evaluated palette.
 *
 * Filtering, pagination and viewing-state controls do not evaluate CSS
 * for the complete palette again. Visible samples execute their concrete
 * scenarios and are inspected against the batch observations.
 */
let nextViewportHeightId = 0;

export class PaletteResults extends HTMLElement {
  private initialized = false;
  private disposed = false;

  private listeners: AbortController | null = null;
  private currentValue: PaletteResultsValue | null = null;

  private analysisRows: readonly PaletteAnalysisRow[] = [];

  private selectedState: State = "default";
  private interactive = false;

  private page = 1;
  private pageSize = 15;

  private manualHeight = false;
  private acceptedHeight: number = PALETTE_VIEWPORT_HEIGHT.initial;

  private heightDraftInvalid = false;

  private readonly views: RowView[] = [];

  private readonly settingsElement = document.createElement("div");

  private readonly controlsElement = document.createElement("div");

  private readonly stateCaptionElement = document.createElement("span");
  private readonly stateSelectElement = document.createElement("select");

  private readonly stateOptions = {
    default: option("default"),
    hover: option("hover"),
    active: option("active"),
  };

  private readonly interactiveLabelElement = document.createElement("label");

  private readonly interactiveInputElement = document.createElement("input");

  private readonly interactiveTextElement = document.createElement("span");

  private readonly queryCaptionElement = document.createElement("span");
  private readonly queryInputElement = document.createElement("input");

  private readonly differenceCaptionElement = document.createElement("span");

  private readonly differenceSelectElement = document.createElement("select");

  private readonly differenceOptions = {
    all: option("all"),
    branch: option("branch"),
    foreground: option("foreground"),
    unavailable: option("unavailable"),
  };

  private readonly pageSizeCaptionElement = document.createElement("span");

  private readonly pageSizeSelectElement = document.createElement("select");

  private readonly heightModeCaptionElement = document.createElement("span");

  private readonly heightModeSelectElement = document.createElement("select");

  private readonly automaticHeightOptionElement = option("automatic");

  private readonly manualHeightOptionElement = option("manual");

  private readonly heightPixelsCaptionElement = document.createElement("span");

  private readonly heightInputElement = document.createElement("input");

  private readonly heightInputLabelElement = field(
    this.heightPixelsCaptionElement,
    this.heightInputElement,
  );

  private readonly heightErrorElement = document.createElement("p");

  private readonly statisticsElement = document.createElement("p");
  private readonly scopeElement = document.createElement("p");

  private readonly viewportElement = document.createElement("div");
  private readonly contentElement = document.createElement("div");
  private readonly headingsElement = document.createElement("div");
  private readonly rowsElement = document.createElement("div");

  private readonly emptyElement = document.createElement("p");

  private readonly navigationElement = document.createElement("div");
  private readonly previousButtonElement = button();
  private readonly rangeElement = document.createElement("span");
  private readonly nextButtonElement = button();

  set value(value: PaletteResultsValue) {
    this.assertActive();

    const changed = this.currentValue?.evaluation !== value.evaluation;

    this.currentValue = value;

    if (changed) {
      this.analysisRows = paletteAnalysisRows(value.evaluation);

      const configuration = value.evaluation.snapshot.configuration;

      this.selectedState = configuration.viewing.state;
      this.interactive = configuration.viewing.interactiveStates;

      this.page = 1;
    }

    if (this.isConnected) {
      this.render();
    }
  }

  connectedCallback(): void {
    this.assertActive();

    this.initialize();
    this.bindEvents();

    if (this.currentValue) {
      this.render();
    }
  }

  disconnectedCallback(): void {
    this.listeners?.abort();
    this.listeners = null;

    this.releaseRows();
  }

  dispose(): void {
    if (this.disposed) return;

    this.listeners?.abort();
    this.listeners = null;

    this.releaseRows();

    this.currentValue = null;
    this.analysisRows = [];

    this.remove();
    this.disposed = true;
  }

  private initialize(): void {
    if (this.initialized) return;

    this.classList.add("tcl-palette-results");

    this.settingsElement.classList.add("tcl-palette-results__settings");

    this.controlsElement.classList.add(
      "fields",
      "tcl-palette-results__controls",
    );

    this.stateSelectElement.append(
      this.stateOptions.default,
      this.stateOptions.hover,
      this.stateOptions.active,
    );

    this.interactiveLabelElement.classList.add("check");
    this.interactiveInputElement.type = "checkbox";

    this.interactiveLabelElement.append(
      this.interactiveInputElement,
      this.interactiveTextElement,
    );

    this.queryInputElement.type = "search";
    this.queryInputElement.autocomplete = "off";

    this.differenceSelectElement.append(
      this.differenceOptions.all,
      this.differenceOptions.branch,
      this.differenceOptions.foreground,
      this.differenceOptions.unavailable,
    );

    for (const size of PALETTE_PAGE_SIZES) {
      const entry = option(String(size));
      entry.textContent = String(size);

      this.pageSizeSelectElement.append(entry);
    }

    this.pageSizeSelectElement.value = String(this.pageSize);

    const heightErrorId = `tcl-palette-height-error-${++nextViewportHeightId}`;

    this.heightModeSelectElement.append(
      this.automaticHeightOptionElement,
      this.manualHeightOptionElement,
    );

    this.heightModeSelectElement.value = "automatic";

    this.heightInputElement.type = "number";
    this.heightInputElement.min = String(PALETTE_VIEWPORT_HEIGHT.minimum);

    this.heightInputElement.max = String(PALETTE_VIEWPORT_HEIGHT.maximum);

    this.heightInputElement.step = "10";
    this.heightInputElement.required = true;
    this.heightInputElement.value = String(this.acceptedHeight);

    this.heightInputElement.setAttribute("aria-describedby", heightErrorId);

    this.heightErrorElement.id = heightErrorId;
    this.heightErrorElement.classList.add("tcl-palette-results__height-error");
    this.heightErrorElement.setAttribute("role", "status");
    /*
     * Reserve one feedback line in both height modes.
     * Switching to manual must not add a separate error row.
     */
    this.heightErrorElement.hidden = false;

    this.controlsElement.append(
      field(this.stateCaptionElement, this.stateSelectElement),
      this.interactiveLabelElement,
      field(this.queryCaptionElement, this.queryInputElement),
      field(this.differenceCaptionElement, this.differenceSelectElement),
      field(this.pageSizeCaptionElement, this.pageSizeSelectElement),
      field(this.heightModeCaptionElement, this.heightModeSelectElement),
      this.heightInputLabelElement,
    );

    this.statisticsElement.classList.add("tcl-palette-results__statistics");

    this.scopeElement.classList.add("hint");

    this.settingsElement.append(
      this.controlsElement,
      this.heightErrorElement,
      this.statisticsElement,
      this.scopeElement,
    );

    this.viewportElement.classList.add("tcl-palette-results__viewport");

    this.viewportElement.tabIndex = 0;
    this.viewportElement.setAttribute("role", "region");

    this.contentElement.classList.add("tcl-palette-results__content");

    this.headingsElement.classList.add("tcl-palette-results__headings");

    this.rowsElement.classList.add("tcl-palette-results__rows");

    this.contentElement.append(this.headingsElement, this.rowsElement);

    this.viewportElement.append(this.contentElement);

    this.emptyElement.classList.add("hint", "tcl-palette-results__empty");

    this.navigationElement.classList.add("tcl-palette-results__navigation");

    this.navigationElement.append(
      this.previousButtonElement,
      this.rangeElement,
      this.nextButtonElement,
    );

    this.append(
      this.settingsElement,
      this.viewportElement,
      this.emptyElement,
      this.navigationElement,
    );

    this.initialized = true;
  }

  private bindEvents(): void {
    this.listeners?.abort();
    this.listeners = new AbortController();

    const { signal } = this.listeners;

    this.heightModeSelectElement.addEventListener(
      "change",
      () => {
        this.manualHeight = this.heightModeSelectElement.value === "manual";

        /*
         * Switching to automatic mode removes the manual limit.
         * Returning to manual preserves and validates its draft.
         */
        this.updateHeight();
      },
      { signal },
    );

    this.heightInputElement.addEventListener(
      "input",
      () => this.updateHeight(),
      { signal },
    );

    this.stateSelectElement.addEventListener(
      "change",
      () => {
        const state = this.stateSelectElement.value;

        if (state !== "default" && state !== "hover" && state !== "active") {
          return;
        }

        this.selectedState = state;
        this.page = 1;

        /*
         * Explicit selection takes priority over any preceding
         * pointer or keyboard press.
         *
         * render() rebuilds the filtered page with fresh interaction
         * state. No old hover/active state survives this transition.
         * The checkbox preference itself remains unchanged.
         */
        this.render();
      },
      { signal },
    );

    this.interactiveInputElement.addEventListener(
      "change",
      () => {
        this.interactive = this.interactiveInputElement.checked;
        this.resetInteraction();
      },
      { signal },
    );

    this.queryInputElement.addEventListener(
      "input",
      () => {
        this.page = 1;
        this.renderPage();
      },
      { signal },
    );

    this.differenceSelectElement.addEventListener(
      "change",
      () => {
        this.page = 1;
        this.renderPage();
      },
      { signal },
    );

    this.pageSizeSelectElement.addEventListener(
      "change",
      () => {
        const size = Number(this.pageSizeSelectElement.value);

        if (!PALETTE_PAGE_SIZES.some((item) => item === size)) {
          return;
        }

        this.pageSize = size;
        this.page = 1;
        this.renderPage();
      },
      { signal },
    );

    this.previousButtonElement.addEventListener(
      "click",
      () => {
        this.page -= 1;
        this.renderPage();
      },
      { signal },
    );

    this.nextButtonElement.addEventListener(
      "click",
      () => {
        this.page += 1;
        this.renderPage();
      },
      { signal },
    );

    const releasePress = (): void => {
      const changed: RowView[] = [];

      for (const row of this.views) {
        if (!row.pointerPressed) continue;

        row.pointerPressed = false;
        changed.push(row);
      }

      this.updateRowStates(changed);
    };

    window.addEventListener("pointerup", releasePress, { signal });
    window.addEventListener("pointercancel", releasePress, { signal });

    window.addEventListener("blur", () => this.resetInteraction(), { signal });

    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.visibilityState === "hidden") {
          this.resetInteraction();
        }
      },
      { signal },
    );
  }

  private render(): void {
    const value = this.currentValue;
    if (!value) return;

    this.initialize();

    const labels = value.labels;
    const comparison = labels.row.comparison;

    this.stateCaptionElement.textContent = labels.state;

    this.stateOptions.default.textContent = comparison.defaultState;
    this.stateOptions.hover.textContent = comparison.hoverState;
    this.stateOptions.active.textContent = comparison.activeState;

    this.stateSelectElement.value = this.selectedState;

    const interactionAvailable =
      value.evaluation.snapshot.configuration.presentation.kind === "button" &&
      this.selectedState === "default";

    this.interactiveTextElement.textContent = labels.interactive;

    /*
     * Preserve the user's preference while the control is hidden.
     * Applicability and preference are separate conditions.
     */
    this.interactiveInputElement.checked = this.interactive;
    this.interactiveInputElement.disabled = !interactionAvailable;
    this.interactiveLabelElement.hidden = !interactionAvailable;

    this.queryCaptionElement.textContent = labels.query;
    this.differenceCaptionElement.textContent = labels.difference;

    this.differenceOptions.all.textContent = labels.all;
    this.differenceOptions.branch.textContent = labels.branch;
    this.differenceOptions.foreground.textContent = labels.foreground;
    this.differenceOptions.unavailable.textContent = labels.unavailable;

    this.pageSizeCaptionElement.textContent = labels.pageSize;

    this.heightModeCaptionElement.textContent = labels.heightMode;

    this.automaticHeightOptionElement.textContent = labels.automaticHeight;

    this.manualHeightOptionElement.textContent = labels.manualHeight;

    this.heightPixelsCaptionElement.textContent = labels.heightPixels;

    /*
     * Do not assign heightInputElement.value here:
     * language and presentation updates must preserve its draft.
     */
    this.updateHeight();

    this.scopeElement.textContent = labels.statisticsScope;

    this.viewportElement.setAttribute("aria-label", labels.region);

    this.previousButtonElement.textContent = labels.previous;
    this.nextButtonElement.textContent = labels.next;

    this.emptyElement.textContent = labels.noMatches;

    const statistics = summarizePalette(value.evaluation, this.selectedState);

    this.statisticsElement.textContent = text(labels.statistics, {
      total: statistics.total,
      references: statistics.references,
      branch: statistics.branchDifferences,
      foreground: statistics.foregroundDifferences,
      incomplete: statistics.incompleteRows,
    });

    const geometry =
      value.evaluation.snapshot.configuration.presentation.geometry[
        value.evaluation.snapshot.configuration.presentation.kind
      ];

    this.style.setProperty(
      "--palette-columns",
      `repeat(${value.evaluation.columns.length}, ${geometry.sceneWidth}px)`,
    );

    const headings = document.createDocumentFragment();

    for (const column of value.evaluation.columns) {
      const heading = document.createElement("h3");
      heading.textContent = comparison[column.id];
      headings.append(heading);
    }

    this.headingsElement.replaceChildren(headings);

    this.renderPage();
  }

  private renderPage(): void {
    const value = this.currentValue;
    if (!value) return;

    const filtered = filterPaletteRows(
      this.analysisRows,
      value.evaluation.columns.map((column) => column.id),
      this.selectedState,
      {
        query: this.queryInputElement.value,

        difference: this.differenceSelectElement
          .value as PaletteDifferenceFilter,
      },
    );

    const page = paginatePalette(filtered, this.page, this.pageSize);

    this.page = page.page;

    this.rangeElement.textContent = text(value.labels.range, {
      from: page.from,
      to: page.to,
      filtered: page.total,
      total: value.evaluation.snapshot.colors.length,
      page: page.pageCount === 0 ? 0 : page.page,
      pages: page.pageCount,
    });

    this.previousButtonElement.disabled =
      page.pageCount === 0 || page.page <= 1;

    this.nextButtonElement.disabled =
      page.pageCount === 0 || page.page >= page.pageCount;

    this.emptyElement.hidden = page.total !== 0;
    this.viewportElement.hidden = page.total === 0;

    const previousScrollTop = this.viewportElement.scrollTop;

    this.releaseRows();

    const fragment = document.createDocumentFragment();

    const configuration = value.evaluation.snapshot.configuration;
    const presentation = configuration.presentation;

    for (const item of page.items) {
      const row: RowView = {
        view: new PaletteResultRow(),
        events: new AbortController(),

        pointerInside: false,
        pointerPressed: false,
        keyboardPressed: false,

        state: this.selectedState,
      };

      this.views.push(row);

      row.view.prepare({
        row: createPaletteRowPresentation(value.evaluation, item),

        kind: presentation.kind,
        content: presentation.content,
        geometry: presentation.geometry[presentation.kind],
        typography: presentation.typography,
        fontBinding: value.fontBinding,

        textPolicy: configuration.textPolicy,

        state: this.selectedState,
        labels: value.labels.row,
      });

      this.bindRowInteraction(row);

      fragment.append(row.view.element);
    }

    this.rowsElement.append(fragment);

    /*
     * All sample preparation and attachment precede CSS reads.
     */
    this.inspectRows(this.views);

    this.viewportElement.scrollTop = previousScrollTop;
  }

  /**
   * Local viewing preference only.
   *
   * Invalid input retains the last accepted manual maximum.
   * Automatic mode ignores, but does not erase, a manual draft.
   * No palette calculation or row reconstruction happens here.
   */
  private updateHeight(): void {
    const input = this.heightInputElement;

    this.heightInputLabelElement.hidden = !this.manualHeight;
    input.disabled = !this.manualHeight;

    this.heightModeSelectElement.value = this.manualHeight
      ? "manual"
      : "automatic";

    if (!this.manualHeight) {
      this.heightDraftInvalid = false;

      input.removeAttribute("aria-invalid");

      this.viewportElement.style.removeProperty("--palette-viewport-height");
    } else {
      const value = input.valueAsNumber;

      const valid =
        input.value.trim() !== "" &&
        !input.validity.badInput &&
        validPaletteViewportHeight(value);

      this.heightDraftInvalid = !valid;

      input.setAttribute("aria-invalid", String(!valid));

      if (valid) {
        this.acceptedHeight = value;
      }

      const height = paletteViewportHeightCSS(this.acceptedHeight);

      if (height !== null) {
        this.viewportElement.style.setProperty(
          "--palette-viewport-height",
          height,
        );
      }
    }

    const message =
      this.heightDraftInvalid && this.currentValue
        ? this.currentValue.labels.invalidHeight
        : "";

    if (this.heightErrorElement.textContent !== message) {
      this.heightErrorElement.textContent = message;
    }

    /*
     * Manual mode always reserves one line.
     * An empty message must not hide its container.
     */
    this.heightErrorElement.hidden = false;
  }

  private canInteract(): boolean {
    return (
      this.interactive &&
      this.selectedState === "default" &&
      this.currentValue?.evaluation.snapshot.configuration.presentation.kind ===
        "button"
    );
  }

  private bindRowInteraction(row: RowView): void {
    const { signal } = row.events;
    const scenes = row.view.scenesElement;

    row.view.element.addEventListener(
      "palette-row-take-request",
      (event) => {
        /*
         * This internal event must not also reach the application.
         * The public request below supplies the authoritative snapshot.
         */
        event.stopPropagation();

        const value = this.currentValue;

        if (!value || this.disposed || event.target !== row.view.element) {
          return;
        }

        const { colorId } = (event as CustomEvent<{ readonly colorId: string }>)
          .detail;

        /*
         * Use the applied result, not the live source editor.
         * Validate identity before forwarding to the owner.
         */
        if (
          !value.evaluation.snapshot.colors.some(
            (color) => color.id === colorId,
          )
        ) {
          return;
        }

        const detail: PaletteTakeRequest = {
          snapshot: value.evaluation.snapshot,
          colorId,
          state: this.selectedState,
        };

        this.dispatchEvent(
          new CustomEvent<PaletteTakeRequest>("palette-take-request", {
            bubbles: true,
            detail,
          }),
        );
      },
      { signal },
    );

    scenes.addEventListener(
      "pointerenter",
      (event) => {
        if (!this.canInteract() || event.pointerType === "touch") {
          return;
        }

        row.pointerInside = true;
        this.updateRowStates([row]);
      },
      { signal },
    );

    scenes.addEventListener(
      "pointerleave",
      () => {
        row.pointerInside = false;
        row.pointerPressed = false;
        this.updateRowStates([row]);
      },
      { signal },
    );

    scenes.addEventListener(
      "pointerdown",
      (event) => {
        if (!this.canInteract() || !event.isPrimary || event.button !== 0) {
          return;
        }

        row.pointerPressed = true;

        if (event.pointerType !== "touch") {
          row.pointerInside = true;
        }

        this.updateRowStates([row]);
      },
      { signal },
    );

    scenes.addEventListener(
      "keydown",
      (event) => {
        if (
          !this.canInteract() ||
          !(event.target instanceof HTMLButtonElement) ||
          (event.key !== " " && event.key !== "Enter")
        ) {
          return;
        }

        row.keyboardPressed = true;
        this.updateRowStates([row]);
      },
      { signal },
    );

    scenes.addEventListener(
      "keyup",
      (event) => {
        if (event.key !== " " && event.key !== "Enter") return;
        if (!row.keyboardPressed) return;

        row.keyboardPressed = false;
        this.updateRowStates([row]);
      },
      { signal },
    );

    scenes.addEventListener(
      "focusout",
      () => {
        if (!row.keyboardPressed) return;

        row.keyboardPressed = false;
        this.updateRowStates([row]);
      },
      { signal },
    );
  }

  private updateRowStates(rows: readonly RowView[]): void {
    const changed: RowView[] = [];

    for (const row of rows) {
      const next: State = !this.canInteract()
        ? this.selectedState
        : row.pointerPressed || row.keyboardPressed
          ? "active"
          : row.pointerInside
            ? "hover"
            : this.selectedState;

      if (next === row.state) continue;

      row.state = next;
      row.view.setState(next);
      changed.push(row);
    }

    this.inspectRows(changed);
  }

  private inspectRows(rows: readonly RowView[]): void {
    /*
     * Read all observations before presentation writes.
     */
    const observations: Array<{
      row: RowView;
      inspections: readonly PaletteCellInspection[];
    }> = rows.map((row) => ({
      row,
      inspections: row.view.inspect(),
    }));

    for (const observation of observations) {
      observation.row.view.presentInspections(observation.inspections);
    }
  }

  private resetInteraction(): void {
    for (const row of this.views) {
      row.pointerInside = false;
      row.pointerPressed = false;
      row.keyboardPressed = false;
    }

    this.updateRowStates(this.views);
  }

  private releaseRows(): void {
    for (const row of this.views) {
      row.events.abort();
      row.view.dispose();
    }

    this.views.length = 0;
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Palette results have been disposed");
    }
  }
}
