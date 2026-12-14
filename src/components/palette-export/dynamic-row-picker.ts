import type { PaletteColor } from "../../domain/palette/palette";

export interface DynamicRowPickerLabels {
  readonly summary: string;
  readonly search: string;
  readonly selected: string;
  readonly unnamed: string;
  readonly reference: string;

  readonly choose: string;
  readonly chosen: string;
  readonly noMatches: string;

  readonly previous: string;
  readonly next: string;

  /** {from}, {to}, {filtered}, {total} */
  readonly range: string;
}

interface DisplayedRow {
  readonly color: PaletteColor;
  readonly ordinal: number;
}

const PAGE_SIZE = 15;

let nextPickerId = 0;

function button(): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.classList.add("button");
  return element;
}

function sourceIdentity(
  color: PaletteColor,
  ordinal: number,
  labels: DynamicRowPickerLabels,
): DocumentFragment {
  const fragment = document.createDocumentFragment();

  const position = document.createElement("span");
  position.textContent = `${ordinal}. `;

  const name = document.createElement("span");
  name.dir = "auto";

  const hasName = color.name.trim() !== "";

  name.textContent =
    color.role === "reference"
      ? labels.reference
      : hasName
        ? color.name
        : labels.unnamed;

  if (color.role !== "reference" && hasName) {
    name.setAttribute("translate", "no");
  }

  const notation = document.createElement("code");
  notation.textContent = color.input.notation;
  notation.dir = "auto";
  notation.setAttribute("translate", "no");

  fragment.append(position, name, document.createTextNode(" · "), notation);

  if (color.path !== undefined) {
    const path = document.createElement("code");
    path.textContent = JSON.stringify(color.path);
    path.dir = "auto";
    path.setAttribute("translate", "no");

    fragment.append(document.createTextNode(" · "), path);
  }

  return fragment;
}

function formatRange(
  template: string,
  values: Readonly<Record<string, number>>,
): string {
  let result = template;

  for (const [key, value] of Object.entries(values)) {
    result = result.replaceAll(`{${key}}`, String(value));
  }

  return result;
}

/**
 * Explicit row selection from the complete applied palette.
 *
 * The owning session stores selectedColorId.
 * This view owns only its search draft and page.
 *
 * Search and pagination do not change selection.
 * No CSS execution, artifact generation or DOM-based export occurs.
 */
export class DynamicRowPicker {
  readonly element = document.createElement("details");

  private labelsValue: DynamicRowPickerLabels;

  private colors: readonly PaletteColor[] = [];
  private selectedColorId: string | null = null;

  private page = 1;
  private disposed = false;

  private readonly events = new AbortController();

  private readonly summaryElement = document.createElement("summary");

  private readonly selectedElement = document.createElement("p");

  private readonly searchLabelElement = document.createElement("label");

  private readonly searchCaptionElement = document.createElement("span");

  private readonly searchElement = document.createElement("input");

  private readonly listElement = document.createElement("ul");

  private readonly emptyElement = document.createElement("p");

  private readonly navigationElement = document.createElement("div");

  private readonly previousElement = button();
  private readonly rangeElement = document.createElement("span");
  private readonly nextElement = button();

  constructor(
    labels: DynamicRowPickerLabels,
    private readonly onSelect: (colorId: string) => void,
  ) {
    this.labelsValue = { ...labels };

    this.element.classList.add("tcl-dynamic-row-picker");

    this.selectedElement.classList.add("tcl-dynamic-row-picker__selected");

    const selectedId = `tcl-dynamic-row-selection-${++nextPickerId}`;

    this.selectedElement.id = selectedId;

    this.searchLabelElement.classList.add("field");

    this.searchElement.type = "search";
    this.searchElement.autocomplete = "off";
    this.searchElement.spellcheck = false;

    this.searchLabelElement.append(
      this.searchCaptionElement,
      this.searchElement,
    );

    this.listElement.classList.add("tcl-dynamic-row-picker__list");

    /*
     * Preserve explicit list semantics when local CSS
     * removes visual list markers.
     */
    this.listElement.setAttribute("role", "list");

    this.emptyElement.classList.add("hint");

    this.navigationElement.classList.add("tcl-dynamic-row-picker__navigation");

    this.navigationElement.append(
      this.previousElement,
      this.rangeElement,
      this.nextElement,
    );

    this.element.append(
      this.summaryElement,
      this.selectedElement,
      this.searchLabelElement,
      this.listElement,
      this.emptyElement,
      this.navigationElement,
    );

    const { signal } = this.events;

    this.searchElement.addEventListener(
      "input",
      () => {
        this.page = 1;
        this.render();
      },
      { signal },
    );

    this.previousElement.addEventListener(
      "click",
      () => {
        this.page -= 1;
        this.render();
      },
      { signal },
    );

    this.nextElement.addEventListener(
      "click",
      () => {
        this.page += 1;
        this.render();
      },
      { signal },
    );

    /*
     * One delegated listener survives page reconstruction.
     * Source identifiers are assigned as DOM data, not markup.
     */
    this.listElement.addEventListener(
      "click",
      (event) => {
        if (!(event.target instanceof Element)) return;

        const target = event.target.closest<HTMLButtonElement>(
          "button[data-color-id]",
        );

        if (!target || !this.listElement.contains(target)) {
          return;
        }

        const colorId = target.dataset.colorId;

        if (
          colorId === undefined ||
          colorId === this.selectedColorId ||
          !this.colors.some((color) => color.id === colorId)
        ) {
          return;
        }

        /*
         * Session notifications may synchronously rebuild the list.
         * Restore focus to the same row action afterwards.
         */
        this.onSelect(colorId);

        if (this.disposed) return;

        const replacement = Array.from(
          this.listElement.querySelectorAll<HTMLButtonElement>(
            "button[data-color-id]",
          ),
        ).find((element) => element.dataset.colorId === colorId);

        replacement?.focus({ preventScroll: true });
      },
      { signal },
    );

    this.render();
  }

  set labels(value: DynamicRowPickerLabels) {
    this.assertActive();

    this.labelsValue = { ...value };

    /*
     * Keep the search draft, page and external selection.
     */
    this.render();
  }

  setValue(
    colors: readonly PaletteColor[],
    selectedColorId: string | null,
  ): void {
    this.assertActive();

    if (colors === this.colors && selectedColorId === this.selectedColorId) {
      return;
    }

    if (colors !== this.colors) {
      this.page = 1;
    }

    this.colors = colors;
    this.selectedColorId = selectedColorId;

    this.render();
  }

  dispose(): void {
    if (this.disposed) return;

    this.events.abort();

    this.colors = [];
    this.selectedColorId = null;

    this.listElement.replaceChildren();
    this.element.remove();

    this.disposed = true;
  }

  private filteredRows(): DisplayedRow[] {
    const query = this.searchElement.value.trim().toLowerCase();

    return this.colors
      .map((color, index) => ({
        color,
        ordinal: index + 1,
      }))
      .filter(({ color }) => {
        if (query === "") return true;

        const searchable = [
          color.id,
          color.name,
          color.input.notation,

          ...(color.path === undefined
            ? []
            : [
                ...color.path,
                color.path.join("."),
                JSON.stringify(color.path),
              ]),
        ]
          .join(" ")
          .toLowerCase();

        return searchable.includes(query);
      });
  }

  private render(): void {
    const labels = this.labelsValue;

    this.summaryElement.textContent = labels.summary;
    this.searchCaptionElement.textContent = labels.search;

    /*
     * Never assign searchElement.value during ordinary updates.
     * The user owns that local viewing draft.
     */
    const selectedIndex = this.colors.findIndex(
      (color) => color.id === this.selectedColorId,
    );

    this.selectedElement.replaceChildren();

    if (selectedIndex >= 0) {
      this.selectedElement.append(
        document.createTextNode(`${labels.selected}: `),

        sourceIdentity(this.colors[selectedIndex], selectedIndex + 1, labels),
      );
    }

    this.selectedElement.hidden = selectedIndex < 0;

    const filtered = this.filteredRows();

    const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

    this.page = Math.max(1, Math.min(this.page, pages));

    const start = (this.page - 1) * PAGE_SIZE;
    const end = Math.min(filtered.length, start + PAGE_SIZE);

    const fragment = document.createDocumentFragment();

    for (const { color, ordinal } of filtered.slice(start, end)) {
      const item = document.createElement("li");

      const identity = document.createElement("div");
      identity.classList.add("tcl-dynamic-row-picker__identity");

      identity.append(sourceIdentity(color, ordinal, labels));

      const choose = button();
      choose.dataset.colorId = color.id;

      const selected = color.id === this.selectedColorId;

      choose.textContent = selected ? labels.chosen : labels.choose;

      /*
       * Keep the selected action focusable.
       * aria-disabled avoids losing focus after selection.
       */
      choose.setAttribute("aria-disabled", String(selected));

      choose.setAttribute("aria-describedby", this.selectedElement.id);

      item.append(identity, choose);
      fragment.append(item);
    }

    this.listElement.replaceChildren(fragment);

    this.emptyElement.textContent = labels.noMatches;
    this.emptyElement.hidden = filtered.length !== 0;

    this.previousElement.textContent = labels.previous;
    this.nextElement.textContent = labels.next;

    this.previousElement.disabled = this.page <= 1;
    this.nextElement.disabled = this.page >= pages;

    this.rangeElement.textContent = formatRange(labels.range, {
      from: filtered.length === 0 ? 0 : start + 1,
      to: end,
      filtered: filtered.length,
      total: this.colors.length,
    });

    this.navigationElement.hidden = filtered.length <= PAGE_SIZE;
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Dynamic row picker has been disposed");
    }
  }
}
