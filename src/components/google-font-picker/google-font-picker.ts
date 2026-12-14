import {
  googleFontStylesheetURL,
  normalizeGoogleFamily,
} from "../../browser/fonts/google-font";

import type { GoogleFontRequest } from "../../browser/fonts/google-font";

import { StatusView } from "../../ui/status/status-view";

import type { StatusPresentation } from "../../ui/status/status";

export interface GoogleFontPickerLabels {
  heading: string;

  family: string;
  weight: string;

  requestNotice: string;
  metadataHint: string;
  cancellationHint: string;

  load: string;
  cancel: string;

  invalidFamily: string;
  invalidWeight: string;
}

export interface GoogleFontPickerValue {
  readonly loading: boolean;
  readonly resourceStatus: StatusPresentation | null;

  /**
   * Accepted portable request, if Google Fonts is the
   * experiment's current font source.
   *
   * Does not mean that a resource is loaded.
   */
  readonly request: GoogleFontRequest | null;

  readonly labels: GoogleFontPickerLabels;
}

let nextPickerId = 0;

function requestKey(request: GoogleFontRequest | null): string {
  return request ? JSON.stringify([request.family, request.weight]) : "";
}

export class GoogleFontPicker extends HTMLElement {
  private initialized = false;
  private disposed = false;

  private listeners: AbortController | null = null;
  private currentValue: GoogleFontPickerValue | null = null;

  private hasInitialValue = false;
  private acceptedRequestKey = "";

  private invalidFamily = false;
  private invalidWeight = false;

  private readonly headingElement = document.createElement("h4");

  private readonly familyLabelElement = document.createElement("label");

  private readonly familyTextElement = document.createElement("span");

  private readonly familyInputElement = document.createElement("input");

  private readonly weightLabelElement = document.createElement("label");

  private readonly weightTextElement = document.createElement("span");

  private readonly weightInputElement = document.createElement("input");

  private readonly requestNoticeElement = document.createElement("p");

  private readonly metadataHintElement = document.createElement("p");

  private readonly cancellationHintElement = document.createElement("p");

  private readonly loadButtonElement = document.createElement("button");

  private readonly cancelButtonElement = document.createElement("button");

  private readonly resourceElement = document.createElement("p");

  private readonly errorElement = document.createElement("p");

  private readonly resourceStatusView = new StatusView(this.resourceElement);

  set value(value: GoogleFontPickerValue) {
    this.assertActive();

    const nextKey = requestKey(value.request);

    const requestChanged =
      !this.hasInitialValue || nextKey !== this.acceptedRequestKey;

    this.currentValue = {
      ...value,

      request: value.request ? { ...value.request } : null,

      labels: { ...value.labels },
    };

    this.hasInitialValue = true;
    this.acceptedRequestKey = nextKey;

    if (requestChanged && value.request) {
      this.writeDraft(value.request);
    }

    if (this.isConnected) {
      this.initialize();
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
    this.listeners?.abort();
    this.resourceStatusView.dispose();
    this.listeners = null;
  }

  /**
   * Explicit replacement when opening/resetting an experiment.
   *
   * Ordinary status and locale updates must use value,
   * without erasing an unfinished request draft.
   */
  replaceDraft(request: GoogleFontRequest | null): void {
    this.assertActive();

    this.writeDraft(
      request ?? {
        family: "",
        weight: 400,
      },
    );

    this.updatePresentation();
  }

  dispose(): void {
    if (this.disposed) return;

    this.listeners?.abort();
    this.remove();

    this.disposed = true;
  }

  private initialize(): void {
    if (this.initialized) return;

    this.classList.add("tcl-google-font-picker");

    const id = ++nextPickerId;
    const errorId = `tcl-google-font-error-${id}`;
    const noticeId = `tcl-google-font-notice-${id}`;
    const metadataId = `tcl-google-font-metadata-${id}`;

    this.headingElement.className = "tcl-google-font-picker__heading";

    this.familyLabelElement.className = "field";
    this.weightLabelElement.className = "field";

    this.familyInputElement.type = "text";
    this.familyInputElement.autocomplete = "off";
    this.familyInputElement.spellcheck = false;

    this.familyInputElement.setAttribute("translate", "no");
    this.familyInputElement.setAttribute(
      "aria-describedby",
      `${metadataId} ${errorId}`,
    );

    this.weightInputElement.type = "number";
    this.weightInputElement.min = "100";
    this.weightInputElement.max = "900";
    this.weightInputElement.step = "100";

    if (this.weightInputElement.value === "") {
      this.weightInputElement.value = "400";
    }

    this.weightInputElement.setAttribute(
      "aria-describedby",
      `${metadataId} ${errorId}`,
    );

    this.familyLabelElement.append(
      this.familyTextElement,
      this.familyInputElement,
    );

    this.weightLabelElement.append(
      this.weightTextElement,
      this.weightInputElement,
    );

    const fieldsElement = document.createElement("div");
    fieldsElement.className = "fields";

    fieldsElement.append(this.familyLabelElement, this.weightLabelElement);

    this.requestNoticeElement.id = noticeId;
    this.requestNoticeElement.className = "tcl-google-font-picker__notice";

    this.metadataHintElement.id = metadataId;
    this.metadataHintElement.className = "hint";

    this.cancellationHintElement.className = "hint";

    for (const button of [this.loadButtonElement, this.cancelButtonElement]) {
      button.type = "button";
      button.className = "button";
    }

    this.loadButtonElement.setAttribute("aria-describedby", noticeId);

    const actionsElement = document.createElement("div");
    actionsElement.className = "tcl-google-font-picker__actions";

    actionsElement.append(this.loadButtonElement, this.cancelButtonElement);

    this.resourceElement.className = "tcl-google-font-picker__resource";

    this.resourceElement.setAttribute("role", "status");
    this.resourceElement.setAttribute("aria-atomic", "true");

    this.errorElement.id = errorId;
    this.errorElement.className = "tcl-google-font-picker__error";

    this.errorElement.setAttribute("role", "status");
    this.errorElement.hidden = true;

    this.append(
      this.headingElement,
      fieldsElement,
      this.requestNoticeElement,
      this.metadataHintElement,
      actionsElement,
      this.cancellationHintElement,
      this.resourceElement,
      this.errorElement,
    );

    this.initialized = true;
  }

  private bindEvents(): void {
    this.listeners?.abort();
    this.listeners = new AbortController();

    const { signal } = this.listeners;

    this.familyInputElement.addEventListener(
      "input",
      () => {
        this.invalidFamily = false;

        this.familyInputElement.removeAttribute("aria-invalid");

        this.renderErrors();
      },
      { signal },
    );

    this.weightInputElement.addEventListener(
      "input",
      () => {
        this.invalidWeight = false;

        this.weightInputElement.removeAttribute("aria-invalid");

        this.renderErrors();
      },
      { signal },
    );

    this.loadButtonElement.addEventListener("click", () => this.requestLoad(), {
      signal,
    });

    this.cancelButtonElement.addEventListener(
      "click",
      () => {
        this.dispatchEvent(
          new CustomEvent("google-font-cancel", {
            bubbles: true,
          }),
        );
      },
      { signal },
    );
  }

  private requestLoad(): void {
    if (!this.currentValue || this.currentValue.loading) {
      return;
    }

    this.invalidFamily = false;
    this.invalidWeight = false;

    let family: string | null = null;

    try {
      family = normalizeGoogleFamily(this.familyInputElement.value);
    } catch {
      this.invalidFamily = true;
    }

    const weight = this.weightInputElement.valueAsNumber;

    this.invalidWeight =
      this.weightInputElement.value.trim() === "" ||
      this.weightInputElement.validity.badInput ||
      !Number.isInteger(weight) ||
      weight < 100 ||
      weight > 900;

    this.familyInputElement.setAttribute(
      "aria-invalid",
      String(this.invalidFamily),
    );

    this.weightInputElement.setAttribute(
      "aria-invalid",
      String(this.invalidWeight),
    );

    this.renderErrors();

    if (family === null || this.invalidFamily || this.invalidWeight) {
      return;
    }

    const request: GoogleFontRequest = {
      family,
      weight,
    };

    /*
     * Validate the final request using the same URL builder
     * as the resource loader. This performs no network request.
     */
    googleFontStylesheetURL(request);

    this.familyInputElement.value = family;

    /*
     * This explicit click is the user's request to contact
     * Google. Merely editing fields dispatches nothing.
     */
    this.dispatchEvent(
      new CustomEvent<GoogleFontRequest>("google-font-load-request", {
        bubbles: true,
        detail: request,
      }),
    );
  }

  private writeDraft(request: GoogleFontRequest): void {
    this.familyInputElement.value = request.family;
    this.weightInputElement.value = String(request.weight);

    this.invalidFamily = false;
    this.invalidWeight = false;

    this.familyInputElement.removeAttribute("aria-invalid");
    this.weightInputElement.removeAttribute("aria-invalid");
  }

  private updatePresentation(): void {
    const value = this.currentValue;

    if (!value || !this.initialized) return;

    const { labels, loading } = value;

    this.headingElement.textContent = labels.heading;
    this.familyTextElement.textContent = labels.family;
    this.weightTextElement.textContent = labels.weight;

    this.requestNoticeElement.textContent = labels.requestNotice;

    this.metadataHintElement.textContent = labels.metadataHint;

    this.cancellationHintElement.textContent = labels.cancellationHint;

    this.loadButtonElement.textContent = labels.load;
    this.cancelButtonElement.textContent = labels.cancel;

    this.familyInputElement.disabled = loading;
    this.weightInputElement.disabled = loading;
    this.loadButtonElement.disabled = loading;

    this.cancelButtonElement.hidden = !loading;

    this.loadButtonElement.setAttribute("aria-busy", String(loading));

    this.resourceStatusView.set(value.resourceStatus);

    this.renderErrors();
  }

  private renderErrors(): void {
    const labels = this.currentValue?.labels;

    const messages: string[] = [];

    if (labels) {
      if (this.invalidFamily) {
        messages.push(labels.invalidFamily);
      }

      if (this.invalidWeight) {
        messages.push(labels.invalidWeight);
      }
    }

    this.errorElement.textContent = messages.join(" ");
    this.errorElement.hidden = messages.length === 0;
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Google Fonts picker has been disposed");
    }
  }
}
