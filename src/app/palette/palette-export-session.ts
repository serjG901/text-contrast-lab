import type {
  EvaluatedPalette,
  PaletteColumnId,
} from "../../browser/palette/evaluate-palette";

import { preparePaletteValues } from "../../exporters/palette/palette-values";

import type { PaletteValuesErrorCode } from "../../exporters/palette/palette-values";

import { PaletteValuesError } from "../../exporters/palette/palette-values";

import { exportPaletteValuesJSON } from "../../exporters/palette/export-values-json";

import type {
  PaletteValuesContent,
  PaletteValuesJSONExport,
} from "../../exporters/palette/export-values-json";

import { exportPaletteValuesCSS } from "../../exporters/palette/export-values-css";

import type {
  PaletteCSSExcludedEntry,
  PaletteValuesCSSArtifact,
} from "../../exporters/palette/export-values-css";

import type {
  ExportNameDependencies,
  ExportNameDiagnostic,
} from "../../exporters/palette/export-names";

export type PaletteFixedExportFormat = "css" | "json";

export interface PaletteExportSettings {
  readonly source: PaletteColumnId;
  readonly content: PaletteValuesContent;
  readonly format: PaletteFixedExportFormat;
  readonly includeReferences: boolean;
}

export type PaletteFixedArtifact =
  | {
      readonly kind: "css";
      readonly artifact: PaletteValuesCSSArtifact;
    }
  | {
      readonly kind: "json";
      readonly artifact: PaletteValuesJSONExport;
    };

export type PaletteExportOperation =
  | { readonly status: "idle" }
  | { readonly status: "preparing" }
  | {
      readonly status: "ready";
      readonly artifact: PaletteFixedArtifact;
    }
  | {
      readonly status: "blocked";

      readonly reason: "partial-confirmation-required" | "no-complete-rows";

      readonly excluded: readonly PaletteCSSExcludedEntry[];
    }
  | {
      readonly status: "error";
      readonly kind: "naming";
      readonly errors: readonly ExportNameDiagnostic[];
    }
  | {
      readonly status: "error";
      readonly kind: "preparation";
      readonly code: PaletteValuesErrorCode;
    }
  | {
      readonly status: "error";
      readonly kind: "unexpected";
    };

export interface PaletteExportSessionState {
  readonly hasEvaluation: boolean;

  readonly settings: PaletteExportSettings;

  readonly availableSources: readonly PaletteColumnId[];

  readonly exportKeys: readonly {
    readonly colorId: string;
    readonly value: string;
  }[];

  readonly partialConfirmed: boolean;

  readonly operation: PaletteExportOperation;
}

export type PaletteExportListener = (state: PaletteExportSessionState) => void;

const INITIAL_SETTINGS: PaletteExportSettings = {
  source: "current",
  content: "background-and-text",
  format: "css",
  includeReferences: false,
};

function assertSettings(
  settings: PaletteExportSettings,
  evaluation: EvaluatedPalette | null,
): void {
  if (
    (settings.source !== "native" &&
      settings.source !== "current" &&
      settings.source !== "pinned") ||
    (settings.content !== "text" &&
      settings.content !== "background-and-text") ||
    (settings.format !== "css" && settings.format !== "json") ||
    typeof settings.includeReferences !== "boolean"
  ) {
    throw new Error("invalid-palette-export-settings");
  }

  if (
    evaluation !== null &&
    !evaluation.columns.some((column) => column.id === settings.source)
  ) {
    throw new Error("palette-export-source-unavailable");
  }
}

/**
 * State for fixed-value palette exports.
 *
 * No DOM, localization, clipboard, downloads or persistence.
 * Dynamic-rule export is a separate consumer of applied conditions.
 *
 * Evaluation and completed artifacts are shared readonly.
 * Consumers must not mutate them.
 */
export class PaletteExportSession {
  private disposed = false;

  private evaluation: EvaluatedPalette | null = null;

  private settingsValue: PaletteExportSettings = {
    ...INITIAL_SETTINGS,
  };

  private contentSelected = false;

  private readonly keys = new Map<string, string>();

  private partialConfirmedValue = false;

  private operationValue: PaletteExportOperation = {
    status: "idle",
  };

  private revision = 0;

  private readonly listeners = new Set<PaletteExportListener>();

  constructor(private readonly namingDependencies?: ExportNameDependencies) {}

  getSnapshot(): PaletteExportSessionState {
    return {
      hasEvaluation: this.evaluation !== null,

      settings: { ...this.settingsValue },

      availableSources:
        this.evaluation?.columns.map((column) => column.id) ?? [],

      exportKeys: Array.from(this.keys, ([colorId, value]) => ({
        colorId,
        value,
      })),

      partialConfirmed: this.partialConfirmedValue,

      /*
       * Large artifacts are not cloned on each notification.
       * Same readonly ownership rule as PaletteSession.
       */
      operation: this.operationValue,
    };
  }

  subscribe(listener: PaletteExportListener): () => void {
    this.assertActive();

    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Set the authoritative applied result, never a filtered page.
   *
   * A new result resets keys instead of guessing correspondence
   * from row positions, names or repeated source paths.
   */
  setEvaluation(evaluation: EvaluatedPalette | null): void {
    this.assertActive();

    if (evaluation === this.evaluation) return;

    if (evaluation !== null && evaluation.columns.length === 0) {
      throw new Error("palette-export-has-no-sources");
    }

    let source = this.settingsValue.source;

    if (
      evaluation !== null &&
      !evaluation.columns.some((column) => column.id === source)
    ) {
      source = evaluation.columns.some((column) => column.id === "current")
        ? "current"
        : evaluation.columns[0].id;
    }

    let content = this.settingsValue.content;

    if (evaluation !== null && !this.contentSelected) {
      const colors = evaluation.snapshot.colors.filter(
        (color) => color.role !== "reference",
      );

      content =
        colors.length > 0 && colors.every((color) => color.path !== undefined)
          ? "text"
          : "background-and-text";
    }

    this.evaluation = evaluation;

    this.settingsValue = {
      ...this.settingsValue,
      source,
      content,
    };

    this.keys.clear();

    this.invalidate();
    this.notify();
  }

  /**
   * Updates preferences without preparing an artifact.
   * Invalid settings are rejected before current state changes.
   */
  setSettings(patch: Partial<PaletteExportSettings>): void {
    this.assertActive();

    const allowed = new Set([
      "source",
      "content",
      "format",
      "includeReferences",
    ]);

    for (const key of Object.keys(patch)) {
      if (!allowed.has(key)) {
        throw new Error("invalid-palette-export-settings");
      }
    }

    const next = {
      ...this.settingsValue,
      ...patch,
    };

    assertSettings(next, this.evaluation);

    if (Object.prototype.hasOwnProperty.call(patch, "content")) {
      this.contentSelected = true;
    }

    if (
      next.source === this.settingsValue.source &&
      next.content === this.settingsValue.content &&
      next.format === this.settingsValue.format &&
      next.includeReferences === this.settingsValue.includeReferences
    ) {
      return;
    }

    this.settingsValue = next;

    this.invalidate();
    this.notify();
  }

  /**
   * Store a key draft exactly as entered.
   *
   * Invalid strings remain available for correction and are
   * diagnosed by export naming during preparation.
   * undefined removes the explicit override.
   */
  setExportKey(colorId: string, value: string | undefined): void {
    this.assertActive();

    if (
      !this.evaluation?.snapshot.colors.some((color) => color.id === colorId)
    ) {
      throw new Error("unknown-palette-export-row");
    }

    if (value !== undefined && typeof value !== "string") {
      throw new Error("invalid-palette-export-key-draft");
    }

    if (
      value === undefined
        ? !this.keys.has(colorId)
        : this.keys.get(colorId) === value
    ) {
      return;
    }

    if (value === undefined) {
      this.keys.delete(colorId);
    } else {
      this.keys.set(colorId, value);
    }

    this.invalidate();
    this.notify();
  }

  /**
   * Authorize omission only after a blocked CSS preparation
   * has exposed the actual excluded rows.
   *
   * Any settings/key/evaluation change resets this permission.
   */
  confirmPartial(value: boolean): void {
    this.assertActive();

    if (typeof value !== "boolean") {
      throw new Error("invalid-partial-confirmation");
    }

    if (value === this.partialConfirmedValue) return;

    if (
      value &&
      (this.operationValue.status !== "blocked" ||
        this.operationValue.reason !== "partial-confirmation-required")
    ) {
      throw new Error("partial-confirmation-without-review");
    }

    this.revision += 1;
    this.partialConfirmedValue = value;
    this.operationValue = { status: "idle" };

    this.notify();
  }

  /**
   * Explicitly prepare the selected artifact.
   *
   * Changes during asynchronous hashing invalidate the result.
   * They do not physically abort an already started digest.
   */
  async prepare(): Promise<void> {
    this.assertActive();

    if (!this.evaluation || this.operationValue.status === "preparing") {
      return;
    }

    const evaluation = this.evaluation;
    const settings = { ...this.settingsValue };
    const exportKeys = new Map(this.keys);
    const allowPartial = this.partialConfirmedValue;

    const revision = ++this.revision;

    this.operationValue = { status: "preparing" };
    this.notify();

    let operation: PaletteExportOperation;

    try {
      const prepared = await preparePaletteValues(
        evaluation,
        {
          source: settings.source,
          includeReferences: settings.includeReferences,
          exportKeys,
        },
        this.namingDependencies,
      );

      if (!this.isCurrent(revision)) return;

      if (prepared.status === "naming-error") {
        operation = {
          status: "error",
          kind: "naming",
          errors: prepared.errors,
        };
      } else if (settings.format === "json") {
        operation = {
          status: "ready",

          artifact: {
            kind: "json",

            artifact: exportPaletteValuesJSON(
              prepared.values,
              settings.content,
            ),
          },
        };
      } else {
        const result = exportPaletteValuesCSS(prepared.values, {
          content: settings.content,
          allowPartial,
        });

        operation =
          result.status === "ready"
            ? {
                status: "ready",

                artifact: {
                  kind: "css",
                  artifact: result.artifact,
                },
              }
            : {
                status: "blocked",
                reason: result.reason,
                excluded: result.excluded,
              };
      }
    } catch (error) {
      if (!this.isCurrent(revision)) return;

      operation =
        error instanceof PaletteValuesError
          ? {
              status: "error",
              kind: "preparation",
              code: error.code,
            }
          : {
              status: "error",
              kind: "unexpected",
            };
    }

    if (!this.isCurrent(revision)) return;

    this.operationValue = operation;
    this.notify();
  }

  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;
    this.revision += 1;

    this.evaluation = null;
    this.keys.clear();

    this.operationValue = { status: "idle" };

    this.listeners.clear();
  }

  private invalidate(): void {
    this.revision += 1;

    this.partialConfirmedValue = false;
    this.operationValue = { status: "idle" };
  }

  private isCurrent(revision: number): boolean {
    return !this.disposed && revision === this.revision;
  }

  private notify(): void {
    if (this.disposed) return;

    for (const listener of [...this.listeners]) {
      listener(this.getSnapshot());
    }
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("palette-export-session-disposed");
    }
  }
}
