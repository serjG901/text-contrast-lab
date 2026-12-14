export interface ExportKeyEntry {
  readonly colorId: string;
  readonly ordinal: number;
  readonly name: string;
  readonly path?: readonly string[];
}

export interface ExportKeyEditorLabels {
  readonly summary: string;
  readonly hint: string;

  readonly unnamed: string;
  readonly tokenPath: string;

  readonly key: string;
  readonly automatic: string;
  readonly automaticPlaceholder: string;

  readonly invalidKey: string;
  readonly duplicateKey: string;

  readonly previous: string;
  readonly next: string;

  /** {from}, {to}, {total}, {page}, {pages} */
  readonly range: string;
}

export interface ExportKeyEditorValue {
  /**
   * Full selected set, not a page of the results viewport.
   * Source order and ordinals come from the applied palette.
   */
  readonly entries: readonly ExportKeyEntry[];

  readonly keys: ReadonlyMap<string, string>;

  /**
   * Structured naming diagnostics are translated by the owner.
   * Values are local row identities, not source paths.
   */
  readonly invalidIds: ReadonlySet<string>;
  readonly duplicateIds: ReadonlySet<string>;

  readonly labels: ExportKeyEditorLabels;
}

interface RowView {
  readonly entry: ExportKeyEntry;

  readonly rootElement: HTMLDivElement;
  readonly nameElement: HTMLParagraphElement;
  readonly pathElement: HTMLParagraphElement;

  readonly keyCaptionElement: HTMLSpanElement;
  readonly inputElement: HTMLInputElement;
  readonly automaticElement: HTMLButtonElement;
  readonly errorElement: HTMLParagraphElement;

  readonly events: AbortController;
}

const PAGE_SIZE = 15;

let nextKeyEditorId = 0;

function button(): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.classList.add("button");
  return element;
}

function format(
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
 * Paginated editor for export-key overrides.
 *
 * The owner/session remains the data source.
 * This module owns only page selection and displayed DOM.
 *
 * onChange(undefined) explicitly removes an override.
 * An empty string is preserved as an invalid draft.
 */
export class ExportKeyEditor {
  readonly element = document.createElement("details");

  private readonly summaryElement = document.createElement("summary");

  private readonly hintElement = document.createElement("p");
  private readonly listElement = document.createElement("div");

  private readonly navigationElement = document.createElement("div");

  private readonly previousElement = button();
  private readonly rangeElement = document.createElement("span");
  private readonly nextElement = button();

  private readonly events = new AbortController();

  private readonly editorId = ++nextKeyEditorId;
  private nextFieldId = 0;

  private readonly rows: RowView[] = [];

  private value: ExportKeyEditorValue | null = null;
  private page = 1;
  private pageSignature = "";

  private disposed = false;

  constructor(
    private readonly onChange: (
      colorId: string,
      value: string | undefined,
    ) => void,
  ) {
    this.element.classList.add("tcl-export-keys");

    this.hintElement.classList.add("hint");

    this.listElement.classList.add("tcl-export-keys__list");

    this.navigationElement.classList.add("tcl-export-keys__navigation");

    this.navigationElement.append(
      this.previousElement,
      this.rangeElement,
      this.nextElement,
    );

    this.element.append(
      this.summaryElement,
      this.hintElement,
      this.listElement,
      this.navigationElement,
    );

    this.previousElement.addEventListener(
      "click",
      () => {
        this.page -= 1;
        this.render();
      },
      { signal: this.events.signal },
    );

    this.nextElement.addEventListener(
      "click",
      () => {
        this.page += 1;
        this.render();
      },
      { signal: this.events.signal },
    );
  }

  setValue(value: ExportKeyEditorValue): void {
    this.assertActive();

    this.value = value;
    this.render();
  }

  dispose(): void {
    if (this.disposed) return;

    this.events.abort();
    this.releaseRows();

    this.value = null;
    this.element.remove();

    this.disposed = true;
  }

  private render(): void {
    const value = this.value;
    if (!value) return;

    const { entries, labels } = value;

    const pages = Math.ceil(entries.length / PAGE_SIZE);

    this.page = Math.max(1, Math.min(this.page, Math.max(1, pages)));

    const start = (this.page - 1) * PAGE_SIZE;
    const visible = entries.slice(start, start + PAGE_SIZE);

    /*
     * Key drafts and translations do not determine row identity.
     * Session notifications during typing must not rebuild inputs.
     */
    const signature = JSON.stringify(
      visible.map((entry) => [
        entry.colorId,
        entry.ordinal,
        entry.name,
        entry.path,
      ]),
    );

    if (signature !== this.pageSignature) {
      this.releaseRows();
      this.pageSignature = signature;

      const fragment = document.createDocumentFragment();

      for (const entry of visible) {
        const row = this.createRow(entry);
        this.rows.push(row);
        fragment.append(row.rootElement);
      }

      this.listElement.append(fragment);
    }

    this.summaryElement.textContent = `${labels.summary}: ${entries.length}`;

    this.hintElement.textContent = labels.hint;

    this.previousElement.textContent = labels.previous;
    this.nextElement.textContent = labels.next;

    this.previousElement.disabled = pages === 0 || this.page <= 1;

    this.nextElement.disabled = pages === 0 || this.page >= pages;

    this.rangeElement.textContent = format(labels.range, {
      from: entries.length === 0 ? 0 : start + 1,
      to: Math.min(entries.length, start + PAGE_SIZE),
      total: entries.length,
      page: pages === 0 ? 0 : this.page,
      pages,
    });

    this.navigationElement.hidden = entries.length <= PAGE_SIZE;

    for (const row of this.rows) {
      this.updateRow(row, value);
    }
  }

  private createRow(entry: ExportKeyEntry): RowView {
    const rootElement = document.createElement("div");
    rootElement.classList.add("tcl-export-keys__row");

    const nameElement = document.createElement("p");

    const pathElement = document.createElement("p");
    pathElement.classList.add("tcl-export-keys__path");

    const labelElement = document.createElement("label");
    labelElement.classList.add("field");

    const keyCaptionElement = document.createElement("span");

    const inputElement = document.createElement("input");
    inputElement.type = "text";
    inputElement.autocomplete = "off";
    inputElement.spellcheck = false;
    inputElement.setAttribute("translate", "no");

    /*
     * No maxLength or native pattern:
     * preserve the full invalid draft for explicit correction.
     */
    const errorId = `tcl-export-key-error-${this.editorId}-${++this.nextFieldId}`;

    inputElement.setAttribute("aria-describedby", errorId);

    const automaticElement = button();

    const errorElement = document.createElement("p");
    errorElement.id = errorId;
    errorElement.classList.add("tcl-export-keys__error");
    errorElement.hidden = true;

    labelElement.append(keyCaptionElement, inputElement);

    const controlsElement = document.createElement("div");
    controlsElement.classList.add("fields");
    controlsElement.append(labelElement, automaticElement);

    rootElement.append(nameElement, pathElement, controlsElement, errorElement);

    const events = new AbortController();

    const row: RowView = {
      entry,

      rootElement,
      nameElement,
      pathElement,

      keyCaptionElement,
      inputElement,
      automaticElement,
      errorElement,

      events,
    };

    inputElement.addEventListener(
      "input",
      () => {
        this.onChange(entry.colorId, inputElement.value);
      },
      { signal: events.signal },
    );

    automaticElement.addEventListener(
      "click",
      () => {
        this.onChange(entry.colorId, undefined);
      },
      { signal: events.signal },
    );

    return row;
  }

  private updateRow(row: RowView, value: ExportKeyEditorValue): void {
    const { labels, keys } = value;
    const { entry } = row;

    const hasName = entry.name.trim() !== "";

    row.nameElement.replaceChildren();

    const ordinalElement = document.createElement("span");
    ordinalElement.textContent = `${entry.ordinal}. `;

    const nameElement = document.createElement("span");
    nameElement.textContent = hasName ? entry.name : labels.unnamed;

    nameElement.dir = "auto";

    if (hasName) {
      nameElement.setAttribute("translate", "no");
    }

    row.nameElement.append(ordinalElement, nameElement);

    row.pathElement.hidden = entry.path === undefined;
    row.pathElement.replaceChildren();

    if (entry.path !== undefined) {
      const caption = document.createElement("span");
      caption.textContent = `${labels.tokenPath}: `;

      const path = document.createElement("code");
      path.textContent = JSON.stringify(entry.path);
      path.dir = "auto";
      path.setAttribute("translate", "no");

      row.pathElement.append(caption, path);
    }

    row.keyCaptionElement.textContent = labels.key;
    const hasOverride = keys.has(entry.colorId);

    row.inputElement.placeholder = hasOverride
      ? ""
      : labels.automaticPlaceholder;

    const draft = keys.get(entry.colorId) ?? "";

    /*
     * The session echoes the exact draft synchronously.
     * Equality prevents unnecessary value assignment and preserves
     * the caret during ordinary input.
     */
    if (row.inputElement.value !== draft) {
      row.inputElement.value = draft;
    }

    row.automaticElement.textContent = labels.automatic;

    const duplicate = value.duplicateIds.has(entry.colorId);
    const invalid = value.invalidIds.has(entry.colorId);

    const message = duplicate
      ? labels.duplicateKey
      : invalid
        ? labels.invalidKey
        : "";

    row.inputElement.setAttribute("aria-invalid", String(duplicate || invalid));

    row.errorElement.textContent = message;
    row.errorElement.hidden = message === "";
  }

  private releaseRows(): void {
    for (const row of this.rows) {
      row.events.abort();
    }

    this.rows.length = 0;
    this.listElement.replaceChildren();
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Export key editor has been disposed");
    }
  }
}
