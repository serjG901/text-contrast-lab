import { copyConfiguration } from "../../domain/experiment/configuration";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import { serializeProjectJSON } from "../../formats/project/project-format";

import {
  createExperimentLink,
  ShareLinkError,
} from "../../formats/share-link/share-link";

import { StatusView } from "../../ui/status/status-view";

export interface ShareDialogLabels {
  heading: string;

  contentsNotice: string;
  privacyNotice: string;
  environmentNotice: string;
  backdropNotice: string;

  namedFontNotice: string;
  missingFontNotice: string;

  linkLabel: string;
  copyLink: string;
  copied: string;
  manualCopy: string;

  downloadJSON: string;
  downloadStarted: string;

  tooLong: string;
  linkFailed: string;
  projectFailed: string;
  downloadFailed: string;

  close: string;
}

type Feedback =
  | { readonly kind: "copied" }
  | { readonly kind: "manual-copy" }
  | { readonly kind: "download-started" }
  | { readonly kind: "download-error" }
  | null;

type LinkProblem = "too-long" | "failed" | null;

let nextDialogId = 0;

const FEEDBACK_DURATION = 4000;

export class ShareDialog extends HTMLElement {
  private initialized = false;
  private disposed = false;

  private listeners: AbortController | null = null;

  private labelsValue: ShareDialogLabels | null = null;

  private projectJSON: string | null = null;
  private experimentLink: string | null = null;

  private linkProblem: LinkProblem = null;
  private projectProblem = false;
  private hasNamedFont = false;

  private returnFocusElement: HTMLElement | null = null;

  private operationSequence = 0;
  private copying = false;

  private feedbackValue: Feedback = null;

  private feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  private feedbackFrame: number | null = null;

  private readonly temporaryURLs = new Set<string>();

  private readonly dialogElement = document.createElement("dialog");

  private readonly headingElement = document.createElement("h2");

  private readonly contentsElement = document.createElement("p");

  private readonly privacyElement = document.createElement("p");

  private readonly environmentElement = document.createElement("p");

  private readonly backdropElement = document.createElement("p");

  private readonly fontNoticeElement = document.createElement("p");

  private readonly linkLabelElement = document.createElement("label");

  private readonly linkLabelTextElement = document.createElement("span");

  private readonly linkInputElement = document.createElement("textarea");

  private readonly errorElement = document.createElement("p");

  private readonly copyButtonElement = document.createElement("button");

  private readonly downloadButtonElement = document.createElement("button");

  private readonly closeButtonElement = document.createElement("button");

  private readonly feedbackElement = document.createElement("p");

  private readonly feedbackStatusView = new StatusView(this.feedbackElement);

  set labels(labels: ShareDialogLabels) {
    this.assertActive();

    this.labelsValue = { ...labels };

    if (this.initialized) {
      this.updatePresentation();
    }
  }

  connectedCallback(): void {
    this.assertActive();

    this.initialize();
    this.bindEvents();
    this.updatePresentation();
  }

  disconnectedCallback(): void {
    this.invalidateOperations();
    this.clearFeedback();

    if (this.dialogElement.open) {
      this.dialogElement.close();
    }

    this.listeners?.abort();
    this.listeners = null;

    this.restoreFocus();
    this.releaseURLs();
  }

  /**
   * Captures one accepted experiment.
   *
   * Call synchronously from the user's Share button action.
   * The caller blocks this action when an active editor draft
   * is invalid.
   */
  openFor(
    configuration: ExperimentConfiguration,
    applicationURL: string,
    opener: HTMLElement,
  ): void {
    this.assertActive();

    if (!this.isConnected) {
      throw new Error("Share dialog must be connected");
    }

    if (!this.labelsValue) {
      throw new Error("Share dialog labels are missing");
    }

    this.initialize();
    this.invalidateOperations();
    this.clearFeedback();

    this.projectJSON = null;
    this.experimentLink = null;

    this.linkProblem = null;
    this.projectProblem = false;
    this.hasNamedFont = false;

    this.returnFocusElement = opener;

    try {
      const snapshot = copyConfiguration(configuration);

      /*
       * Named fonts require an installed family.
       * Local fonts require the recipient to reconnect their file.
       * Neither resource is embedded in this export.
       */
      this.hasNamedFont =
        snapshot.presentation.typography.font.kind !== "generic";

      /*
       * JSON is prepared independently of URL availability.
       * An oversized link must not remove the file alternative.
       */
      this.projectJSON = serializeProjectJSON(snapshot);

      try {
        this.experimentLink = createExperimentLink(snapshot, applicationURL);
      } catch (error) {
        this.linkProblem =
          error instanceof ShareLinkError && error.code === "too-long"
            ? "too-long"
            : "failed";
      }
    } catch {
      this.projectProblem = true;
    }

    this.updatePresentation();

    if (!this.dialogElement.open) {
      this.dialogElement.showModal();
    }

    /*
     * Do not focus/select a very long URL automatically.
     * Start with the heading; copying remains one explicit action.
     */
    this.headingElement.focus({ preventScroll: true });
  }

  dispose(): void {
    if (this.disposed) return;

    if (this.dialogElement.open) {
      this.dialogElement.close();
    }

    this.invalidateOperations();
    this.clearFeedback();

    this.listeners?.abort();
    this.listeners = null;

    this.restoreFocus();
    this.releaseURLs();

    this.remove();

    this.feedbackStatusView.dispose();
    this.disposed = true;
  }

  private initialize(): void {
    if (this.initialized) return;

    const id = ++nextDialogId;

    const headingId = `tcl-share-heading-${id}`;
    const contentsId = `tcl-share-contents-${id}`;

    this.dialogElement.className = "tcl-share-dialog";
    this.dialogElement.setAttribute("aria-labelledby", headingId);

    this.dialogElement.setAttribute("aria-describedby", contentsId);

    this.headingElement.id = headingId;
    this.headingElement.tabIndex = -1;

    this.contentsElement.id = contentsId;

    this.privacyElement.className = "tcl-share-dialog__privacy";

    this.environmentElement.className = "hint";
    this.backdropElement.className = "hint";
    this.fontNoticeElement.className = "hint";

    this.linkLabelElement.className = "field";

    this.linkInputElement.readOnly = true;
    this.linkInputElement.rows = 3;
    this.linkInputElement.spellcheck = false;

    this.linkInputElement.setAttribute("translate", "no");
    this.linkInputElement.setAttribute("dir", "ltr");

    this.linkLabelElement.append(
      this.linkLabelTextElement,
      this.linkInputElement,
    );

    this.errorElement.className = "tcl-share-dialog__error";

    this.errorElement.hidden = true;

    const actionsElement = document.createElement("div");
    actionsElement.className = "tcl-share-dialog__actions";

    for (const button of [
      this.copyButtonElement,
      this.downloadButtonElement,
      this.closeButtonElement,
    ]) {
      button.type = "button";
      button.className = "button";
    }

    actionsElement.append(
      this.copyButtonElement,
      this.downloadButtonElement,
      this.closeButtonElement,
    );

    /*
     * The live-region exists before user actions.
     */
    this.feedbackElement.className = "tcl-share-dialog__feedback";

    this.feedbackElement.setAttribute("role", "status");
    this.feedbackElement.setAttribute("aria-atomic", "true");

    this.dialogElement.append(
      this.headingElement,
      this.contentsElement,
      this.privacyElement,
      this.environmentElement,
      this.backdropElement,
      this.fontNoticeElement,
      this.linkLabelElement,
      this.errorElement,
      actionsElement,
      this.feedbackElement,
    );

    this.append(this.dialogElement);

    this.initialized = true;
  }

  private bindEvents(): void {
    this.listeners?.abort();
    this.listeners = new AbortController();

    const { signal } = this.listeners;

    this.copyButtonElement.addEventListener(
      "click",
      () => {
        void this.copyLink();
      },
      { signal },
    );

    this.downloadButtonElement.addEventListener(
      "click",
      () => this.downloadProject(),
      { signal },
    );

    this.closeButtonElement.addEventListener(
      "click",
      () => this.dialogElement.close(),
      { signal },
    );

    this.dialogElement.addEventListener(
      "close",
      () => {
        this.invalidateOperations();
        this.clearFeedback();
        this.restoreFocus();
      },
      { signal },
    );

    /*
     * Native Escape/cancel behavior is preserved.
     * We do not prevent the cancel event.
     */
  }

  private updatePresentation(): void {
    const labels = this.labelsValue;
    if (!labels || !this.initialized) return;

    this.headingElement.textContent = labels.heading;

    this.contentsElement.textContent = labels.contentsNotice;

    this.privacyElement.textContent = labels.privacyNotice;

    this.environmentElement.textContent = labels.environmentNotice;

    this.backdropElement.textContent = labels.backdropNotice;

    this.fontNoticeElement.hidden = !this.hasNamedFont;

    this.fontNoticeElement.textContent = this.hasNamedFont
      ? `${labels.namedFontNotice} ${labels.missingFontNotice}`
      : "";

    this.linkLabelTextElement.textContent = labels.linkLabel;

    this.linkLabelElement.hidden = this.experimentLink === null;

    if (this.linkInputElement.value !== (this.experimentLink ?? "")) {
      this.linkInputElement.value = this.experimentLink ?? "";
    }

    this.copyButtonElement.textContent = labels.copyLink;
    this.downloadButtonElement.textContent = labels.downloadJSON;
    this.closeButtonElement.textContent = labels.close;

    this.copyButtonElement.disabled =
      this.copying || this.experimentLink === null;

    this.copyButtonElement.setAttribute("aria-busy", String(this.copying));

    this.downloadButtonElement.disabled = this.projectJSON === null;

    const problem = this.projectProblem
      ? labels.projectFailed
      : this.linkProblem === "too-long"
        ? labels.tooLong
        : this.linkProblem === "failed"
          ? labels.linkFailed
          : "";

    this.errorElement.textContent = problem;
    this.errorElement.hidden = problem === "";

    this.renderFeedback();
  }

  private async copyLink(): Promise<void> {
    if (
      this.copying ||
      this.experimentLink === null ||
      !this.dialogElement.open
    ) {
      return;
    }

    const link = this.experimentLink;
    const sequence = ++this.operationSequence;

    this.copying = true;
    this.clearFeedback();
    this.updatePresentation();

    const isCurrent = (): boolean =>
      !this.disposed &&
      this.isConnected &&
      this.dialogElement.open &&
      this.operationSequence === sequence;

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard API unavailable");
      }

      await navigator.clipboard.writeText(link);

      if (!isCurrent()) return;

      this.showFeedback({ kind: "copied" });
    } catch {
      if (!isCurrent()) return;

      /*
       * Unlike successful copying, manual fallback intentionally
       * focuses the URL field so Ctrl/Cmd+C works predictably.
       */
      this.linkInputElement.focus();
      this.linkInputElement.select();

      this.showFeedback({ kind: "manual-copy" });
    } finally {
      if (this.operationSequence === sequence) {
        this.copying = false;

        if (this.isConnected) {
          this.updatePresentation();
        }
      }
    }
  }

  private downloadProject(): void {
    if (this.projectJSON === null || !this.dialogElement.open) {
      return;
    }

    let url: string | null = null;
    let anchor: HTMLAnchorElement | null = null;

    try {
      url = URL.createObjectURL(
        new Blob([this.projectJSON], {
          type: "application/json;charset=utf-8",
        }),
      );

      this.temporaryURLs.add(url);

      anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "text-contrast-lab-experiment.json";
      anchor.hidden = true;

      /*
       * Keep the temporary action inside the active modal dialog.
       */
      this.dialogElement.append(anchor);
      anchor.click();

      this.showFeedback({ kind: "download-started" });

      const completedURL = url;

      setTimeout(() => {
        this.revokeURL(completedURL);
      }, 30_000);
    } catch {
      if (url) this.revokeURL(url);

      this.showFeedback({ kind: "download-error" });
    } finally {
      anchor?.remove();
    }
  }

  private showFeedback(feedback: Exclude<Feedback, null>): void {
    this.clearFeedback();
    this.feedbackValue = feedback;

    const sequence = this.operationSequence;

    /*
     * Separate clearing and setting the live-region.
     * Actual repeated announcements still require manual
     * assistive-technology verification.
     */
    this.feedbackFrame = requestAnimationFrame(() => {
      this.feedbackFrame = null;

      if (
        this.disposed ||
        !this.isConnected ||
        !this.dialogElement.open ||
        sequence !== this.operationSequence
      ) {
        return;
      }

      this.renderFeedback();

      if (feedback.kind === "copied" || feedback.kind === "download-started") {
        this.feedbackTimer = setTimeout(() => {
          this.feedbackTimer = null;
          this.feedbackValue = null;
          this.renderFeedback();
        }, FEEDBACK_DURATION);
      }
    });
  }

  private renderFeedback(): void {
    const labels = this.labelsValue;
    const feedback = this.feedbackValue;

    if (!labels || !feedback) {
      this.feedbackElement.removeAttribute("data-kind");
      this.feedbackStatusView.set(null);
      return;
    }

    switch (feedback.kind) {
      case "copied":
        this.feedbackElement.dataset.kind = "success";

        this.feedbackStatusView.set({
          tone: "success",
          message: labels.copied,
        });

        break;

      case "download-started":
        this.feedbackElement.dataset.kind = "success";

        this.feedbackStatusView.set({
          tone: "success",
          message: labels.downloadStarted,
        });

        break;

      case "manual-copy":
        this.feedbackElement.dataset.kind = "warning";

        this.feedbackStatusView.set({
          tone: "warning",
          message: labels.manualCopy,
        });

        break;

      case "download-error":
        this.feedbackElement.dataset.kind = "error";

        this.feedbackStatusView.set({
          tone: "error",
          message: labels.downloadFailed,
        });

        break;
    }
  }

  private clearFeedback(): void {
    if (this.feedbackTimer !== null) {
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = null;
    }

    if (this.feedbackFrame !== null) {
      cancelAnimationFrame(this.feedbackFrame);
      this.feedbackFrame = null;
    }

    this.feedbackValue = null;

    this.feedbackElement.removeAttribute("data-kind");
    this.feedbackStatusView.set(null);
  }

  private invalidateOperations(): void {
    this.operationSequence++;
    this.copying = false;
  }

  private restoreFocus(): void {
    const target = this.returnFocusElement;
    this.returnFocusElement = null;

    if (
      target?.isConnected &&
      !target.matches(":disabled, [inert]") &&
      !target.closest("[inert]")
    ) {
      target.focus({ preventScroll: true });
    }
  }

  private revokeURL(url: string): void {
    if (!this.temporaryURLs.delete(url)) return;
    URL.revokeObjectURL(url);
  }

  private releaseURLs(): void {
    for (const url of this.temporaryURLs) {
      URL.revokeObjectURL(url);
    }

    this.temporaryURLs.clear();
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Share dialog has been disposed");
    }
  }
}
