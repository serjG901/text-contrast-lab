import "./palette-controller.css";

import type { PaletteDefinition } from "../../domain/palette/palette";

import { PaletteError } from "../../domain/palette/palette";

import {
  PaletteGenerator,
  registerPaletteGenerator,
} from "../../components/palette-generator";

import type { PaletteGeneratorLabels } from "../../components/palette-generator";

import {
  CustomPaletteEditor,
  registerCustomPaletteEditor,
} from "../../components/custom-palette-editor";

import type { CustomPaletteLabels } from "../../components/custom-palette-editor";

import {
  DtcgImporter,
  registerDtcgImporter,
} from "../../components/dtcg-importer";

import type {
  DtcgImporterLabels,
  DtcgImporterRequestDetail,
  DtcgImportOwnerError,
} from "../../components/dtcg-importer";

import type { ConfirmationContent } from "../../components/confirm-dialog";

import { StatusView } from "../../ui/status/status-view";

export interface PaletteSettingsLabels {
  readonly heading: string;
  readonly description: string;
  readonly stageNotice: string;

  readonly source: string;
  readonly generatorSource: string;
  readonly customSource: string;

  readonly importHeading: string;

  readonly resetGenerator: string;
  readonly clearCustom: string;
  readonly clearFailed: string;

  readonly clearConfirmation: ConfirmationContent;

  readonly generator: PaletteGeneratorLabels;
  readonly custom: CustomPaletteLabels;
  readonly importer: DtcgImporterLabels;
}

export interface PaletteControllerOptions {
  /**
   * Uses the application's existing shared confirmation dialog.
   * A false result leaves all rows and drafts unchanged.
   */
  readonly confirmClear: (
    content: ConfirmationContent,
    opener: HTMLElement,
  ) => Promise<boolean>;
}

export interface PaletteSettingsDraftDetail {
  readonly valid: boolean;
  readonly definition: PaletteDefinition | null;
}

type Source = "generator" | "custom";

/**
 * Owns palette source controls and the import-to-draft boundary.
 *
 * Does not evaluate or apply a palette, modify the single sample,
 * or serialize a project.
 *
 * The supplied empty host is dedicated to this controller.
 */
export class PaletteController {
  private disposed = false;

  private readonly events = new AbortController();

  private labelsValue: PaletteSettingsLabels;

  private sourceValue: Source = "generator";

  private clearing = false;
  private clearFailed = false;

  private readonly descriptionElement = document.createElement("p");

  private readonly stageElement = document.createElement("p");
  private readonly stageView = new StatusView(this.stageElement);

  private readonly sourceLabelElement = document.createElement("label");
  private readonly sourceTextElement = document.createElement("span");
  private readonly sourceSelectElement = document.createElement("select");

  private readonly generatorOptionElement = document.createElement("option");

  private readonly customOptionElement = document.createElement("option");

  private readonly generatorPanelElement = document.createElement("div");

  private readonly customPanelElement = document.createElement("div");

  private readonly generatorActionsElement = document.createElement("div");

  private readonly customActionsElement = document.createElement("div");

  private readonly resetGeneratorButtonElement =
    document.createElement("button");

  private readonly clearCustomButtonElement = document.createElement("button");

  private readonly importDetailsElement = document.createElement("details");

  private readonly importSummaryElement = document.createElement("summary");

  private readonly feedbackElement = document.createElement("p");
  private readonly feedbackView = new StatusView(this.feedbackElement);

  private readonly generator: PaletteGenerator;
  private readonly customEditor: CustomPaletteEditor;
  private readonly importer: DtcgImporter;

  constructor(
    private readonly hostElement: HTMLElement,
    labels: PaletteSettingsLabels,
    private readonly options: PaletteControllerOptions,
  ) {
    this.labelsValue = structuredClone(labels);

    registerPaletteGenerator();
    registerCustomPaletteEditor();
    registerDtcgImporter();

    this.generator = document.createElement(
      "tcl-palette-generator",
    ) as PaletteGenerator;

    this.customEditor = document.createElement(
      "tcl-custom-palette-editor",
    ) as CustomPaletteEditor;

    this.importer = document.createElement("tcl-dtcg-importer") as DtcgImporter;

    this.generator.labels = this.labelsValue.generator;
    this.customEditor.labels = this.labelsValue.custom;
    this.importer.labels = this.labelsValue.importer;

    this.initialize();
    this.bindEvents();
    this.updatePresentation();
  }

  set labels(value: PaletteSettingsLabels) {
    this.assertActive();

    this.labelsValue = structuredClone(value);

    /*
     * Translation changes presentation, not editor drafts,
     * selected files, reports or confirmations.
     */
    this.generator.labels = this.labelsValue.generator;
    this.customEditor.labels = this.labelsValue.custom;
    this.importer.labels = this.labelsValue.importer;

    this.updatePresentation();
  }

  get valid(): boolean {
    this.assertActive();

    return this.sourceValue === "generator"
      ? this.generator.valid
      : this.customEditor.valid;
  }

  get definition(): PaletteDefinition | null {
    this.assertActive();

    return this.sourceValue === "generator"
      ? this.generator.definition
      : this.customEditor.definition;
  }

  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;

    this.events.abort();

    this.generator.dispose();
    this.customEditor.dispose();
    this.importer.dispose();

    this.stageView.dispose();
    this.feedbackView.dispose();

    this.hostElement.replaceChildren();
    this.hostElement.classList.remove("tcl-palette-settings");
  }

  private initialize(): void {
    this.hostElement.classList.add("tcl-palette-settings");

    this.descriptionElement.classList.add("hint");

    this.stageElement.classList.add("tcl-palette-settings__stage");

    this.sourceLabelElement.classList.add("field");

    this.generatorOptionElement.value = "generator";
    this.customOptionElement.value = "custom";

    this.sourceSelectElement.append(
      this.generatorOptionElement,
      this.customOptionElement,
    );

    this.sourceSelectElement.value = this.sourceValue;

    this.sourceLabelElement.append(
      this.sourceTextElement,
      this.sourceSelectElement,
    );

    this.generatorActionsElement.classList.add("tcl-palette-settings__actions");

    this.customActionsElement.classList.add("tcl-palette-settings__actions");

    for (const element of [
      this.resetGeneratorButtonElement,
      this.clearCustomButtonElement,
    ]) {
      element.type = "button";
      element.classList.add("button");
    }

    this.clearCustomButtonElement.setAttribute("aria-haspopup", "dialog");

    this.generatorActionsElement.append(this.resetGeneratorButtonElement);

    this.customActionsElement.append(this.clearCustomButtonElement);

    this.generatorPanelElement.append(
      this.generator,
      this.generatorActionsElement,
    );

    this.importDetailsElement.classList.add("tcl-palette-settings__import");

    this.importDetailsElement.append(this.importSummaryElement, this.importer);

    this.customPanelElement.append(
      this.importDetailsElement,
      this.customEditor,
      this.customActionsElement,
    );

    /*
     * Keep the live-region connected and empty until an error.
     * Successful resets and clears need no separate message.
     * Import feedback belongs only to DtcgImporter.
     */
    this.feedbackElement.classList.add("tcl-palette-settings__feedback");

    this.feedbackElement.setAttribute("role", "status");
    this.feedbackElement.setAttribute("aria-atomic", "true");

    this.hostElement.append(
      this.descriptionElement,
      this.stageElement,
      this.sourceLabelElement,
      this.generatorPanelElement,
      this.customPanelElement,
      this.feedbackElement,
    );
  }

  private bindEvents(): void {
    const { signal } = this.events;

    this.sourceSelectElement.addEventListener(
      "change",
      () => {
        const value = this.sourceSelectElement.value;

        if (value !== "generator" && value !== "custom") return;

        this.sourceValue = value;

        this.updatePresentation();
        this.publishDraft();
      },
      { signal },
    );

    this.generator.addEventListener(
      "palette-generator-draft-change",
      () => {
        if (this.sourceValue === "generator") {
          this.publishDraft();
        }
      },
      { signal },
    );

    this.customEditor.addEventListener(
      "custom-palette-draft-change",
      () => {
        this.clearFailed = false;
        this.renderFeedback();

        if (this.sourceValue === "custom") {
          this.publishDraft();
        }
      },
      { signal },
    );

    this.resetGeneratorButtonElement.addEventListener(
      "click",
      () => {
        if (this.clearing) return;

        /*
         * Emits one complete draft event.
         * Updated fields are the visible reset result.
         */
        this.generator.resetDefaults();
      },
      { signal },
    );

    this.clearCustomButtonElement.addEventListener(
      "click",
      () => {
        void this.clearCustom();
      },
      { signal },
    );

    this.importer.addEventListener(
      "dtcg-import-request",
      (event) => {
        this.handleImport(event as CustomEvent<DtcgImporterRequestDetail>);
      },
      { signal },
    );
  }

  private async clearCustom(): Promise<void> {
    if (this.disposed || this.clearing || this.customEditor.count === 0) {
      return;
    }

    this.clearing = true;
    this.clearFailed = false;
    this.renderFeedback();

    try {
      const accepted = await this.options.confirmClear(
        this.labelsValue.clearConfirmation,
        this.clearCustomButtonElement,
      );

      if (this.disposed || !accepted) return;

      /*
       * The editor's persistent empty state is the visible result.
       * Generator settings and importer report remain untouched.
       */
      this.customEditor.replaceColors([]);
    } catch (error) {
      if (this.disposed) return;

      this.clearFailed = true;
      this.renderFeedback();

      console.error("Clearing custom palette failed:", error);
    } finally {
      this.clearing = false;
    }
  }

  private handleImport(event: CustomEvent<DtcgImporterRequestDetail>): void {
    if (
      this.disposed ||
      this.clearing ||
      event.target !== this.importer ||
      event.defaultPrevented
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const request = event.detail;

    try {
      if (request.action === "add") {
        this.customEditor.addColors(request.colors);
      } else {
        this.customEditor.replaceColors(request.colors);
      }
    } catch (error) {
      this.importer.finishRequest(request.requestId, {
        kind: "error",
        code: this.classifyImportProblem(error),
      });

      if (!(error instanceof PaletteError)) {
        console.error("Palette draft import failed:", error);
      }

      return;
    }

    this.importer.finishRequest(request.requestId, {
      kind: "success",
    });
  }

  private classifyImportProblem(error: unknown): DtcgImportOwnerError {
    if (error instanceof PaletteError) {
      if (error.code === "too-many-colors") {
        return "tooManyColors";
      }

      if (
        error.code === "invalid-entry" ||
        error.code === "duplicate-id" ||
        error.code === "empty-palette"
      ) {
        return "invalidImport";
      }
    }

    return "importFailed";
  }

  private updatePresentation(): void {
    const labels = this.labelsValue;

    this.descriptionElement.textContent = labels.description;

    this.stageView.set({
      tone: "neutral",
      message: labels.stageNotice,
    });

    this.sourceTextElement.textContent = labels.source;

    this.generatorOptionElement.textContent = labels.generatorSource;

    this.customOptionElement.textContent = labels.customSource;

    this.importSummaryElement.textContent = labels.importHeading;

    this.resetGeneratorButtonElement.textContent = labels.resetGenerator;

    this.clearCustomButtonElement.textContent = labels.clearCustom;

    this.generatorPanelElement.hidden = this.sourceValue !== "generator";

    this.customPanelElement.hidden = this.sourceValue !== "custom";

    /*
     * Keep the clear button enabled so the shared confirmation
     * dialog can return focus to it after clearing.
     * With an empty editor the action is a no-op.
     */
    this.renderFeedback();
  }

  private renderFeedback(): void {
    this.feedbackView.set(
      this.clearFailed
        ? {
            tone: "error",
            message: this.labelsValue.clearFailed,
          }
        : null,
    );
  }

  private publishDraft(): void {
    const definition = this.definition;

    const detail: PaletteSettingsDraftDetail = {
      valid: definition !== null,
      definition,
    };

    this.hostElement.dispatchEvent(
      new CustomEvent<PaletteSettingsDraftDetail>(
        "palette-settings-draft-change",
        {
          bubbles: true,
          detail,
        },
      ),
    );
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("Palette controller has been disposed");
    }
  }
}
