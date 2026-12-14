import { requireOpaque } from "../../domain/colors/srgb";

import type { OpaqueSRGB } from "../../domain/colors/srgb";

import type {
  EvaluatedPalette,
  PaletteColumnId,
} from "../../browser/palette/evaluate-palette";

import {
  exportPaletteDynamicRule,
  PaletteDynamicError,
} from "../../exporters/palette/export-dynamic-rule";

import type {
  PaletteDynamicErrorCode,
  PaletteDynamicExport,
  PaletteDynamicFormat,
} from "../../exporters/palette/export-dynamic-rule";

import { verifyExport } from "../../browser/verification/verify-export";

import type { ExportVerificationReport } from "../../browser/verification/verify-export";

export interface PaletteDynamicSettings {
  readonly source: PaletteColumnId;
  readonly format: PaletteDynamicFormat;
  readonly colorId: string | null;
  readonly fallback: OpaqueSRGB;
}

export type PaletteDynamicGeneration =
  | {
      readonly status: "idle";
    }
  | {
      readonly status: "ready";
      readonly value: PaletteDynamicExport;
    }
  | {
      readonly status: "error";
      readonly kind: "input";
      readonly code: PaletteDynamicErrorCode;
    }
  | {
      readonly status: "error";
      readonly kind: "unexpected";
    };

export type PaletteDynamicVerification =
  | {
      readonly status: "not-verified";
    }
  | {
      readonly status: "running";
    }
  | {
      readonly status: "completed";
      readonly report: ExportVerificationReport;
    }
  | {
      readonly status: "error";
    };

export interface PaletteDynamicSessionState {
  readonly hasEvaluation: boolean;
  readonly availableSources: readonly PaletteColumnId[];

  readonly settings: PaletteDynamicSettings;

  readonly generation: PaletteDynamicGeneration;
  readonly verification: PaletteDynamicVerification;

  readonly verificationAllowed: boolean;
}

export type PaletteDynamicListener = (
  state: PaletteDynamicSessionState,
) => void;

export interface PaletteDynamicDependencies {
  readonly verify: typeof verifyExport;
}

/**
 * Dynamic export from one complete applied palette.
 *
 * No DOM, localized strings, clipboard or downloads.
 *
 * Settings are independent of the fixed-values export session.
 * Ready artifacts and reports are shared readonly.
 * Consumers must not mutate them.
 */
export class PaletteDynamicExportSession {
  private disposed = false;

  private evaluation: EvaluatedPalette | null = null;

  private settingsValue: PaletteDynamicSettings;

  private generationValue: PaletteDynamicGeneration = {
    status: "idle",
  };

  private verificationValue: PaletteDynamicVerification = {
    status: "not-verified",
  };

  private verificationAllowedValue = true;

  private verificationController: AbortController | null = null;
  private verificationSequence = 0;

  private readonly listeners = new Set<PaletteDynamicListener>();

  constructor(
    fallback: OpaqueSRGB,
    private readonly dependencies: PaletteDynamicDependencies = {
      verify: verifyExport,
    },
  ) {
    this.settingsValue = {
      source: "current",
      format: "css-color-class",
      colorId: null,
      fallback: requireOpaque(fallback),
    };
  }

  getSnapshot(): PaletteDynamicSessionState {
    return {
      hasEvaluation: this.evaluation !== null,

      availableSources:
        this.evaluation?.columns.map((column) => column.id) ?? [],

      settings: {
        ...this.settingsValue,
        fallback: requireOpaque(this.settingsValue.fallback),
      },

      generation: this.generationValue,
      verification: this.verificationValue,

      verificationAllowed: this.verificationAllowedValue,
    };
  }

  subscribe(listener: PaletteDynamicListener): () => void {
    this.assertActive();

    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * A new applied result keeps source/format/fallback preferences.
   * The example row resets to the first row of the new full set.
   *
   * Do not transfer selection by a coincident local row id.
   */
  setEvaluation(evaluation: EvaluatedPalette | null): void {
    this.assertActive();

    if (evaluation === this.evaluation) return;

    if (
      evaluation !== null &&
      (evaluation.columns.length === 0 ||
        evaluation.snapshot.colors.length === 0)
    ) {
      throw new Error("invalid-dynamic-export-evaluation");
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

    this.evaluation = evaluation;

    this.settingsValue = {
      ...this.settingsValue,
      source,

      colorId: evaluation?.snapshot.colors[0]?.id ?? null,
    };

    this.invalidate();
    this.notify();
  }

  setSettings(patch: Partial<PaletteDynamicSettings>): void {
    this.assertActive();

    const allowed = new Set(["source", "format", "colorId", "fallback"]);

    for (const key of Object.keys(patch)) {
      if (!allowed.has(key)) {
        throw new Error("invalid-dynamic-export-settings");
      }
    }

    const next: PaletteDynamicSettings = {
      ...this.settingsValue,
      ...patch,
    };

    if (
      (next.source !== "native" &&
        next.source !== "current" &&
        next.source !== "pinned") ||
      (next.format !== "css-color-class" &&
        next.format !== "css-color-functions") ||
      (next.colorId !== null && typeof next.colorId !== "string")
    ) {
      throw new Error("invalid-dynamic-export-settings");
    }

    if (this.evaluation !== null) {
      if (
        !this.evaluation.columns.some((column) => column.id === next.source)
      ) {
        throw new Error("dynamic-export-source-unavailable");
      }

      if (
        next.colorId === null ||
        !this.evaluation.snapshot.colors.some(
          (color) => color.id === next.colorId,
        )
      ) {
        throw new Error("dynamic-export-row-unavailable");
      }
    }

    const fallback = requireOpaque(next.fallback);

    const unchanged =
      next.source === this.settingsValue.source &&
      next.format === this.settingsValue.format &&
      next.colorId === this.settingsValue.colorId &&
      fallback.channels.every(
        (channel, index) =>
          channel === this.settingsValue.fallback.channels[index],
      );

    if (unchanged) return;

    this.settingsValue = {
      ...next,
      fallback,
    };

    this.invalidate();
    this.notify();
  }

  /**
   * Controls verification availability, not code generation.
   *
   * Environment changes invalidate an earlier report.
   * For example, forced-colors must not retain an apparently
   * current verification from the previous environment.
   */
  setVerificationAllowed(value: boolean): void {
    this.assertActive();

    if (typeof value !== "boolean") {
      throw new Error("invalid-verification-availability");
    }

    if (value === this.verificationAllowedValue) return;

    this.verificationAllowedValue = value;

    this.abortVerification();
    this.verificationValue = {
      status: "not-verified",
    };

    this.notify();
  }

  /**
   * Explicit generation.
   * Generation does not mean successful CSS execution.
   */
  prepare(): void {
    this.assertActive();

    const evaluation = this.evaluation;
    const settings = this.settingsValue;

    if (!evaluation || settings.colorId === null) return;

    this.invalidate();

    try {
      const value =
        settings.format === "css-color-class"
          ? exportPaletteDynamicRule(evaluation, {
              source: settings.source,
              colorId: settings.colorId,
              format: "css-color-class",
              fallback: settings.fallback,
            })
          : exportPaletteDynamicRule(evaluation, {
              source: settings.source,
              colorId: settings.colorId,
              format: "css-color-functions",
            });

      this.generationValue = {
        status: "ready",
        value,
      };
    } catch (error) {
      this.generationValue =
        error instanceof PaletteDynamicError
          ? {
              status: "error",
              kind: "input",
              code: error.code,
            }
          : {
              status: "error",
              kind: "unexpected",
            };
    }

    this.notify();
  }

  /**
   * Verify the exact ready artifact and its captured configuration.
   * Late reports cannot attach to another generated artifact.
   */
  async verify(): Promise<void> {
    this.assertActive();

    if (
      !this.verificationAllowedValue ||
      this.generationValue.status !== "ready" ||
      this.verificationValue.status === "running"
    ) {
      return;
    }

    const generated = this.generationValue.value;

    this.abortVerification();

    const controller = new AbortController();
    const sequence = this.verificationSequence;

    this.verificationController = controller;
    this.verificationValue = {
      status: "running",
    };

    /*
     * Capture the supplied artifact before notifying listeners.
     * The verification API also captures its own independent input.
     */
    const artifact = structuredClone(generated.artifact);
    const configuration = structuredClone(generated.configuration);

    this.notify();

    if (!this.isCurrent(sequence, controller, generated)) {
      return;
    }

    try {
      const report = await this.dependencies.verify(
        artifact,
        configuration,
        controller.signal,
      );

      if (!this.isCurrent(sequence, controller, generated)) {
        return;
      }

      this.verificationController = null;

      this.verificationValue = {
        status: "completed",
        report,
      };
    } catch {
      if (!this.isCurrent(sequence, controller, generated)) {
        return;
      }

      this.verificationController = null;

      this.verificationValue = {
        status: "error",
      };
    }

    this.notify();
  }

  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;
    this.abortVerification();

    this.evaluation = null;

    this.generationValue = {
      status: "idle",
    };

    this.verificationValue = {
      status: "not-verified",
    };

    this.listeners.clear();
  }

  private invalidate(): void {
    this.abortVerification();

    this.generationValue = {
      status: "idle",
    };

    this.verificationValue = {
      status: "not-verified",
    };
  }

  private abortVerification(): void {
    this.verificationSequence += 1;

    this.verificationController?.abort();
    this.verificationController = null;
  }

  private isCurrent(
    sequence: number,
    controller: AbortController,
    generated: PaletteDynamicExport,
  ): boolean {
    return (
      !this.disposed &&
      !controller.signal.aborted &&
      sequence === this.verificationSequence &&
      this.verificationController === controller &&
      this.generationValue.status === "ready" &&
      this.generationValue.value === generated
    );
  }

  private notify(): void {
    if (this.disposed) return;

    for (const listener of [...this.listeners]) {
      listener(this.getSnapshot());
    }
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("palette-dynamic-export-session-disposed");
    }
  }
}
