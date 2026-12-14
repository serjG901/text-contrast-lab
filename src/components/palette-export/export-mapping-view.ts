import type { PaletteValuesCSSArtifact } from "../../exporters/palette/export-values-css";

export interface ExportMappingViewLabels {
  readonly hint: string;
  readonly summary: string;
  readonly excludedSummary: string;
  readonly jsonSummary: string;

  readonly unnamed: string;
  readonly tokenPath: string;
  readonly exportKey: string;
  readonly unavailableStates: string;

  readonly previous: string;
  readonly next: string;

  /** {from}, {to}, {total} */
  readonly range: string;

  readonly defaultState: string;
  readonly hoverState: string;
  readonly activeState: string;
}

interface PagedList {
  readonly element: HTMLDetailsElement;
  readonly summaryElement: HTMLElement;
  readonly listElement: HTMLOListElement;

  readonly navigationElement: HTMLDivElement;
  readonly previousElement: HTMLButtonElement;
  readonly rangeElement: HTMLSpanElement;
  readonly nextElement: HTMLButtonElement;

  page: number;
}

const PAGE_SIZE = 15;

function button(): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.classList.add("button");
  return element;
}

function pagedList(): PagedList {
  const element = document.createElement("details");

  const summaryElement = document.createElement("summary");

  const listElement = document.createElement("ol");

  /*
   * Local CSS removes visual markers because each item shows
   * its original full-palette ordinal.
   */
  listElement.setAttribute("role", "list");

  const navigationElement = document.createElement("div");
  navigationElement.classList.add("tcl-export-mapping__navigation");

  const previousElement = button();
  const rangeElement = document.createElement("span");
  const nextElement = button();

  navigationElement.append(previousElement, rangeElement, nextElement);

  element.append(summaryElement, listElement, navigationElement);

  return {
    element,
    summaryElement,
    listElement,
    navigationElement,
    previousElement,
    rangeElement,
    nextElement,
    page: 1,
  };
}

function code(value: string): HTMLElement {
  const element = document.createElement("code");

  element.textContent = value;
  element.dir = "auto";
  element.setAttribute("translate", "no");

  return element;
}

function dataLine(caption: string, value: string): HTMLParagraphElement {
  const element = document.createElement("p");

  element.append(document.createTextNode(`${caption}: `), code(value));

  return element;
}

function range(
  template: string,
  from: number,
  to: number,
  total: number,
): string {
  return template
    .replaceAll("{from}", String(from))
    .replaceAll("{to}", String(to))
    .replaceAll("{total}", String(total));
}

/**
 * Review of an already prepared CSS mapping.
 *
 * Does not prepare names, change export settings or evaluate colors.
 * The artifact is shared through its readonly contract.
 *
 * Lists are paginated independently.
 * Full mapping JSON is inserted into DOM only while requested.
 */
export class ExportMappingView {
  readonly element = document.createElement("div");

  private labelsValue: ExportMappingViewLabels;

  private artifactValue: PaletteValuesCSSArtifact | null = null;

  private readonly hintElement = document.createElement("p");

  private readonly included = pagedList();
  private readonly excluded = pagedList();

  private readonly jsonElement = document.createElement("details");

  private readonly jsonSummaryElement = document.createElement("summary");

  private readonly jsonPreElement = document.createElement("pre");

  private readonly jsonCodeElement = document.createElement("code");

  private readonly events = new AbortController();

  private disposed = false;

  constructor(labels: ExportMappingViewLabels) {
    this.labelsValue = { ...labels };

    this.element.classList.add("tcl-export-mapping");

    this.jsonPreElement.classList.add("tcl-palette-export__code");

    this.jsonPreElement.tabIndex = 0;
    this.jsonPreElement.setAttribute("translate", "no");

    this.jsonCodeElement.setAttribute("translate", "no");

    this.jsonPreElement.append(this.jsonCodeElement);

    this.jsonElement.append(this.jsonSummaryElement, this.jsonPreElement);

    this.hintElement.classList.add("hint");

    this.element.append(
      this.hintElement,
      this.included.element,
      this.excluded.element,
      this.jsonElement,
    );

    this.bindPagination(this.included);
    this.bindPagination(this.excluded);

    this.jsonElement.addEventListener("toggle", () => this.renderJSON(), {
      signal: this.events.signal,
    });

    this.render();
  }

  set labels(value: ExportMappingViewLabels) {
    this.assertActive();

    this.labelsValue = { ...value };
    this.render();
  }

  setArtifact(value: PaletteValuesCSSArtifact | null): void {
    this.assertActive();

    if (value === this.artifactValue) return;

    this.artifactValue = value;

    this.included.page = 1;
    this.excluded.page = 1;

    /*
     * Do not silently replace a large open JSON preview
     * with another artifact.
     */
    this.jsonElement.open = false;
    this.jsonCodeElement.textContent = "";

    this.render();
  }

  dispose(): void {
    if (this.disposed) return;

    this.events.abort();

    this.artifactValue = null;
    this.jsonCodeElement.textContent = "";

    this.included.listElement.replaceChildren();
    this.excluded.listElement.replaceChildren();

    this.element.remove();
    this.disposed = true;
  }

  private bindPagination(view: PagedList): void {
    const { signal } = this.events;

    view.previousElement.addEventListener(
      "click",
      () => {
        view.page -= 1;
        this.render();
      },
      { signal },
    );

    view.nextElement.addEventListener(
      "click",
      () => {
        view.page += 1;
        this.render();
      },
      { signal },
    );
  }

  private render(): void {
    const artifact = this.artifactValue;
    const labels = this.labelsValue;

    this.element.hidden = artifact === null;

    this.hintElement.textContent = labels.hint;

    this.jsonSummaryElement.textContent = labels.jsonSummary;

    this.jsonPreElement.setAttribute("aria-label", labels.jsonSummary);

    if (!artifact) {
      this.included.listElement.replaceChildren();
      this.excluded.listElement.replaceChildren();
      this.jsonCodeElement.textContent = "";
      return;
    }

    const mapping = artifact.mapping;

    this.renderList(
      this.included,
      labels.summary,
      mapping.rows.length,
      (index) => {
        const row = mapping.rows[index];

        const item = this.identityItem(row);

        const properties = document.createElement("ul");

        /*
         * Read actual exported properties.
         * In text-only mode background names are absent.
         */
        for (const property of Object.values(row.properties)) {
          if (property === undefined) continue;

          const entry = document.createElement("li");
          entry.append(code(property));
          properties.append(entry);
        }

        item.append(properties);

        return item;
      },
    );

    this.renderList(
      this.excluded,
      labels.excludedSummary,
      mapping.excluded.length,
      (index) => {
        const row = mapping.excluded[index];

        const item = this.identityItem(row);

        const stateNames = row.unavailableStates.map((state) => {
          switch (state) {
            case "default":
              return labels.defaultState;

            case "hover":
              return labels.hoverState;

            case "active":
              return labels.activeState;
          }
        });

        const explanation = document.createElement("p");

        explanation.textContent = `${labels.unavailableStates}: ${stateNames.join(", ")}`;

        item.append(explanation);

        return item;
      },
    );

    this.renderJSON();
  }

  private identityItem(row: {
    readonly ordinal: number;
    readonly name: string;
    readonly path?: readonly string[];
    readonly exportKey?: string;
  }): HTMLLIElement {
    const labels = this.labelsValue;

    const item = document.createElement("li");

    const heading = document.createElement("p");
    heading.classList.add("tcl-export-mapping__name");

    const name = document.createElement("span");
    const hasName = row.name.trim() !== "";

    name.textContent = hasName ? row.name : labels.unnamed;

    name.dir = "auto";

    if (hasName) {
      name.setAttribute("translate", "no");
    }

    heading.append(document.createTextNode(`${row.ordinal}. `), name);

    item.append(heading);

    if (row.path !== undefined) {
      item.append(dataLine(labels.tokenPath, JSON.stringify(row.path)));
    }

    if (row.exportKey !== undefined) {
      item.append(dataLine(labels.exportKey, row.exportKey));
    }

    return item;
  }

  private renderList(
    view: PagedList,
    title: string,
    total: number,
    createItem: (index: number) => HTMLLIElement,
  ): void {
    const labels = this.labelsValue;

    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

    view.page = Math.max(1, Math.min(view.page, pages));

    const start = (view.page - 1) * PAGE_SIZE;
    const end = Math.min(total, start + PAGE_SIZE);

    view.element.hidden = total === 0;
    view.summaryElement.textContent = `${title}: ${total}`;

    /*
     * Items already display the original full-palette ordinal.
     * Suppress automatic list markers through local CSS.
     */
    const fragment = document.createDocumentFragment();

    for (let index = start; index < end; index += 1) {
      fragment.append(createItem(index));
    }

    view.listElement.replaceChildren(fragment);

    view.previousElement.textContent = labels.previous;
    view.nextElement.textContent = labels.next;

    view.previousElement.disabled = view.page <= 1;
    view.nextElement.disabled = view.page >= pages;

    view.rangeElement.textContent = range(
      labels.range,
      total === 0 ? 0 : start + 1,
      end,
      total,
    );

    view.navigationElement.hidden = total <= PAGE_SIZE;
  }

  private renderJSON(): void {
    const content =
      this.jsonElement.open && this.artifactValue
        ? this.artifactValue.mappingJSON
        : "";

    if (this.jsonCodeElement.textContent !== content) {
      this.jsonCodeElement.textContent = content;
    }
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Export mapping view has been disposed");
    }
  }
}
