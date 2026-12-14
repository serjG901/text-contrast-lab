import { createPaletteSnapshot } from "../../domain/palette/palette-snapshot";

import type { PaletteSnapshot } from "../../domain/palette/palette-snapshot";

import {
  evaluatePalette,
  PaletteExecutionError,
} from "../../browser/palette/evaluate-palette";

import type {
  EvaluatedPalette,
  EvaluatePaletteOptions,
  PaletteProgress,
} from "../../browser/palette/evaluate-palette";

export type PaletteOperation =
  | {
      readonly status: "idle";
    }
  | {
      readonly status: "running";
      readonly progress: PaletteProgress;
    }
  | {
      readonly status: "completed";
    }
  | {
      readonly status: "cancelled";
    }
  | {
      readonly status: "error";
      readonly code: "forced-colors" | "evaluation-failed";
    };

export interface PaletteSessionState {
  /**
   * Last completely applied result.
   * Retained during a new calculation, cancellation or failure.
   */
  readonly applied: EvaluatedPalette | null;

  readonly operation: PaletteOperation;

  /**
   * Color inputs differ from current accepted conditions.
   * Presentation-only changes do not need to change the key.
   */
  readonly stale: boolean;
}

export type PaletteEvaluator = (
  snapshot: PaletteSnapshot,
  options: EvaluatePaletteOptions,
) => Promise<EvaluatedPalette>;

export type PaletteSessionListener = (state: PaletteSessionState) => void;

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

/**
 * Application lifecycle for one applied palette.
 *
 * Does not read editors or DOM.
 * Does not persist projects.
 * Does not calculate filters or statistics.
 */
export class PaletteSession {
  private appliedValue: EvaluatedPalette | null = null;
  private operationValue: PaletteOperation = { status: "idle" };

  private expectedColorKey: string | null = null;

  private controller: AbortController | null = null;
  private requestSequence = 0;

  private disposed = false;

  private readonly listeners = new Set<PaletteSessionListener>();

  constructor(private readonly evaluator: PaletteEvaluator = evaluatePalette) {}

  /**
   * Large applied data is shared through a readonly contract.
   * Consumers must not mutate it.
   *
   * Avoid cloning the complete palette on every progress update.
   */
  getSnapshot(): PaletteSessionState {
    return {
      applied: this.appliedValue,
      operation: structuredClone(this.operationValue),

      stale:
        this.appliedValue !== null &&
        (this.expectedColorKey === null ||
          this.appliedValue.snapshot.colorKey !== this.expectedColorKey),
    };
  }

  subscribe(listener: PaletteSessionListener): () => void {
    this.assertActive();

    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Update expected accepted color inputs.
   *
   * null means there is no currently valid/defined comparison key.
   * It does not erase the last applied result.
   *
   * Does not automatically cancel a running operation.
   * A finished old request may be retained but marked stale.
   */
  setExpectedColorKey(key: string | null): void {
    this.assertActive();

    if (key === this.expectedColorKey) return;

    this.expectedColorKey = key;
    this.notify();
  }

  /**
   * Apply one accepted snapshot.
   *
   * Starting another request supersedes the previous request.
   * Only the latest successful operation can replace applied data.
   */
  async apply(input: PaletteSnapshot): Promise<void> {
    this.assertActive();

    /*
     * Validate/copy before interrupting an existing operation.
     * An invalid request must not destroy a valid running request.
     */
    const snapshot = createPaletteSnapshot(input.configuration, input.colors);

    this.controller?.abort();

    const controller = new AbortController();
    const sequence = ++this.requestSequence;

    this.controller = controller;
    this.expectedColorKey = snapshot.colorKey;

    this.operationValue = {
      status: "running",

      progress: {
        completed: 0,
        total: snapshot.colors.length,
      },
    };

    this.notify();

    let result: EvaluatedPalette;

    try {
      result = await this.evaluator(snapshot, {
        signal: controller.signal,

        onProgress: (progress) => {
          if (!this.isCurrent(sequence, controller)) return;

          this.operationValue = {
            status: "running",
            progress: { ...progress },
          };

          this.notify();
        },
      });
    } catch (error) {
      if (!this.isCurrent(sequence, controller)) return;

      this.controller = null;

      this.operationValue = isAbortError(error)
        ? { status: "cancelled" }
        : {
            status: "error",

            code:
              error instanceof PaletteExecutionError &&
              error.code === "forced-colors"
                ? "forced-colors"
                : "evaluation-failed",
          };

      this.notify();
      return;
    }

    if (!this.isCurrent(sequence, controller)) return;

    this.controller = null;
    this.appliedValue = result;
    this.operationValue = { status: "completed" };

    this.notify();
  }

  /**
   * Cancels applying the pending result.
   * Retains the last successfully applied palette.
   */
  cancel(): void {
    this.assertActive();

    if (this.controller === null) return;

    this.requestSequence++;

    this.controller.abort();
    this.controller = null;

    this.operationValue = { status: "cancelled" };

    this.notify();
  }

  /**
   * Explicitly discard the applied palette and pending work.
   */
  clear(): void {
    this.assertActive();

    this.requestSequence++;

    this.controller?.abort();
    this.controller = null;

    this.appliedValue = null;
    this.expectedColorKey = null;
    this.operationValue = { status: "idle" };

    this.notify();
  }

  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;
    this.requestSequence++;

    this.controller?.abort();
    this.controller = null;

    this.appliedValue = null;
    this.listeners.clear();
  }

  private isCurrent(sequence: number, controller: AbortController): boolean {
    return (
      !this.disposed &&
      !controller.signal.aborted &&
      sequence === this.requestSequence &&
      this.controller === controller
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
      throw new Error("palette-session-disposed");
    }
  }
}
