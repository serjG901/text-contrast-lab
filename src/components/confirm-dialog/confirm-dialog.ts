export interface ConfirmationContent {
  readonly heading: string;
  readonly description: string;

  /**
   * An optional persistent warning:
   * for example, replacement of invalid editor drafts.
   */
  readonly warning?: string;

  readonly note?: string;

  readonly accept: string;
  readonly cancel: string;
}

let nextConfirmationId = 0;

export class ConfirmDialog extends HTMLElement {
  private initialized = false;
  private disposed = false;

  private listeners: AbortController | null = null;

  private contentValue: ConfirmationContent | null = null;

  private pendingResolve: ((accepted: boolean) => void) | null = null;

  private returnFocusElement: HTMLElement | null = null;

  private readonly dialogElement = document.createElement("dialog");

  private readonly headingElement = document.createElement("h2");

  private readonly descriptionElement = document.createElement("p");

  private readonly warningElement = document.createElement("p");

  private readonly noteElement = document.createElement("p");

  private readonly cancelButtonElement = document.createElement("button");

  private readonly acceptButtonElement = document.createElement("button");

  connectedCallback(): void {
    this.assertActive();
    this.initialize();
    this.bindEvents();
    this.updatePresentation();
  }

  disconnectedCallback(): void {
    /*
     * Abort listeners before closing so the queued native
     * close event cannot complete another request.
     */
    this.listeners?.abort();
    this.listeners = null;

    this.finish(false);
  }

  /**
   * Replaces localized presentation without changing
   * the pending decision.
   */
  set content(value: ConfirmationContent) {
    this.assertActive();

    this.contentValue = { ...value };

    if (this.initialized) {
      this.updatePresentation();
    }
  }

  /**
   * Opens a modal confirmation and resolves with the decision.
   *
   * The caller applies any state changes only after receiving true.
   */
  request(
    content: ConfirmationContent,
    opener: HTMLElement | null,
  ): Promise<boolean> {
    this.assertActive();

    if (!this.isConnected) {
      throw new Error("Confirmation dialog must be connected");
    }

    this.initialize();

    /*
     * Cancel a preceding request without closing/reopening
     * an already open dialog or moving focus through its opener.
     */
    const previousResolve = this.pendingResolve;

    this.pendingResolve = null;
    this.returnFocusElement = null;

    previousResolve?.(false);

    this.contentValue = { ...content };
    this.returnFocusElement = opener;

    this.updatePresentation();

    return new Promise<boolean>((resolve, reject) => {
      this.pendingResolve = resolve;

      try {
        if (!this.dialogElement.open) {
          this.dialogElement.showModal();
        }

        this.headingElement.focus({
          preventScroll: true,
        });
      } catch (error) {
        this.pendingResolve = null;
        this.returnFocusElement = null;

        reject(error);
      }
    });
  }

  dispose(): void {
    if (this.disposed) return;

    this.listeners?.abort();
    this.listeners = null;

    this.finish(false);

    this.remove();
    this.disposed = true;
  }

  private initialize(): void {
    if (this.initialized) return;

    const id = ++nextConfirmationId;
    const headingId = `tcl-confirm-heading-${id}`;
    const descriptionId = `tcl-confirm-description-${id}`;

    this.dialogElement.className = "tcl-confirm-dialog";

    this.dialogElement.setAttribute("aria-labelledby", headingId);

    this.dialogElement.setAttribute("aria-describedby", descriptionId);

    this.headingElement.id = headingId;
    this.headingElement.tabIndex = -1;

    this.descriptionElement.id = descriptionId;

    this.warningElement.className = "tcl-confirm-dialog__warning";

    this.noteElement.className = "hint";

    this.cancelButtonElement.type = "button";
    this.cancelButtonElement.className = "button";

    this.acceptButtonElement.type = "button";
    this.acceptButtonElement.className = "button";

    const actionsElement = document.createElement("div");
    actionsElement.className = "tcl-confirm-dialog__actions";

    /*
     * The non-destructive action comes first.
     * Initial focus is still placed on the heading.
     */
    actionsElement.append(this.cancelButtonElement, this.acceptButtonElement);

    this.dialogElement.append(
      this.headingElement,
      this.descriptionElement,
      this.warningElement,
      this.noteElement,
      actionsElement,
    );

    this.append(this.dialogElement);
    this.initialized = true;
  }

  private bindEvents(): void {
    this.listeners?.abort();
    this.listeners = new AbortController();

    const { signal } = this.listeners;

    this.cancelButtonElement.addEventListener(
      "click",
      () => this.finish(false),
      { signal },
    );

    this.acceptButtonElement.addEventListener(
      "click",
      () => this.finish(true),
      { signal },
    );

    this.dialogElement.addEventListener(
      "cancel",
      (event) => {
        /*
         * Handle Escape through the same completion path.
         * No state is applied merely because the dialog closed.
         */
        event.preventDefault();
        this.finish(false);
      },
      { signal },
    );

    this.dialogElement.addEventListener(
      "close",
      () => {
        /*
         * A close event can be queued by an earlier close().
         * Ignore it if a new request has already reopened
         * the dialog.
         */
        if (this.dialogElement.open) return;

        this.finish(false);
      },
      { signal },
    );
  }

  private updatePresentation(): void {
    const content = this.contentValue;
    if (!content || !this.initialized) return;

    this.headingElement.textContent = content.heading;
    this.descriptionElement.textContent = content.description;

    this.warningElement.textContent = content.warning ?? "";
    this.warningElement.hidden = !content.warning;

    this.noteElement.textContent = content.note ?? "";
    this.noteElement.hidden = !content.note;

    this.acceptButtonElement.textContent = content.accept;
    this.cancelButtonElement.textContent = content.cancel;
  }

  private finish(accepted: boolean): void {
    /*
     * Clear the request before close(), so subsequent native
     * events cannot resolve it for a second time.
     */
    const resolve = this.pendingResolve;
    const opener = this.returnFocusElement;

    this.pendingResolve = null;
    this.returnFocusElement = null;

    if (this.dialogElement.open) {
      this.dialogElement.close();
    }

    if (
      opener?.isConnected &&
      !opener.matches(":disabled, [inert]") &&
      !opener.closest("[inert]")
    ) {
      opener.focus({ preventScroll: true });
    }

    resolve?.(accepted);
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Confirmation dialog has been disposed");
    }
  }
}
