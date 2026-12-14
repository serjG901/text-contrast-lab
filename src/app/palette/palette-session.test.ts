import { describe, expect, it, vi } from "vitest";

import { parseHex } from "../../domain/colors/srgb";

import {
  createExperiment,
  defaultBackdrop,
} from "../../domain/experiment/configuration";

import { createPalette } from "../../domain/palette/palette";

import { createPaletteSnapshot } from "../../domain/palette/palette-snapshot";

import type { PaletteSnapshot } from "../../domain/palette/palette-snapshot";

import { PaletteExecutionError } from "../../browser/palette/evaluate-palette";

import type {
  EvaluatedPalette,
  EvaluatePaletteOptions,
} from "../../browser/palette/evaluate-palette";

import { PaletteSession } from "./palette-session";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;

  const promise = new Promise<T>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });

  return { promise, resolve, reject };
}

function snapshot(threshold = 0.5): PaletteSnapshot {
  const initial = createExperiment(
    {
      label: "Sample",
      text: "Sample text",
    },
    defaultBackdrop(false),
  );

  const configuration = {
    ...initial,

    current: {
      ...initial.current,

      model: {
        ...initial.current.model,
        threshold,
      },
    },
  };

  const colors = createPalette({
    kind: "custom",

    colors: [
      {
        id: "primary",
        name: "Primary",
        input: parseHex("#2080df"),
      },
    ],
  });

  return createPaletteSnapshot(configuration, colors);
}

/**
 * Minimal lifecycle fixture.
 * CSS/result correctness belongs to evaluator tests.
 */
function result(source: PaletteSnapshot): EvaluatedPalette {
  return {
    version: 1,
    runtime: "tcl-palette-css",
    runtimeVersion: 1,

    snapshot: source,
    columns: [],
    rows: [],

    environment: {
      userAgent: "test",
    },
  };
}

describe("palette session", () => {
  it("starts without an applied palette", () => {
    const session = new PaletteSession(async (input) => result(input));

    expect(session.getSnapshot()).toEqual({
      applied: null,
      operation: { status: "idle" },
      stale: false,
    });
  });

  it("applies only a complete successful result", async () => {
    const pending = deferred<EvaluatedPalette>();

    const session = new PaletteSession(async () => pending.promise);

    const input = snapshot();
    const running = session.apply(input);

    expect(session.getSnapshot().applied).toBeNull();

    expect(session.getSnapshot().operation).toEqual({
      status: "running",

      progress: {
        completed: 0,
        total: 1,
      },
    });

    pending.resolve(result(input));
    await running;

    expect(session.getSnapshot().applied?.snapshot.colorKey).toBe(
      input.colorKey,
    );

    expect(session.getSnapshot().operation.status).toBe("completed");

    expect(session.getSnapshot().stale).toBe(false);
  });

  it("publishes progress without applying partial data", async () => {
    const pending = deferred<EvaluatedPalette>();
    let options: EvaluatePaletteOptions | null = null;

    const session = new PaletteSession(async (_input, receivedOptions) => {
      options = receivedOptions;
      return pending.promise;
    });

    const input = snapshot();
    const running = session.apply(input);

    if (options === null) {
      throw new Error("Expected evaluation options");
    }

    const captured = options as EvaluatePaletteOptions;

    captured.onProgress?.({
      completed: 1,
      total: 1,
    });

    expect(session.getSnapshot().operation).toEqual({
      status: "running",

      progress: {
        completed: 1,
        total: 1,
      },
    });

    expect(session.getSnapshot().applied).toBeNull();

    pending.resolve(result(input));
    await running;
  });

  it("retains the previous result when a new request fails", async () => {
    const evaluator = vi.fn(async (input: PaletteSnapshot) => result(input));

    const session = new PaletteSession(evaluator);

    await session.apply(snapshot(0.5));
    const previous = session.getSnapshot().applied;

    evaluator.mockRejectedValueOnce(new Error("evaluation failed"));

    await session.apply(snapshot(0.7));

    expect(session.getSnapshot().applied).toBe(previous);

    expect(session.getSnapshot().operation).toEqual({
      status: "error",
      code: "evaluation-failed",
    });

    expect(session.getSnapshot().stale).toBe(true);
  });

  it("reports forced-colors separately", async () => {
    const session = new PaletteSession(async () => {
      throw new PaletteExecutionError("forced-colors");
    });

    await session.apply(snapshot());

    expect(session.getSnapshot().operation).toEqual({
      status: "error",
      code: "forced-colors",
    });
  });

  it("does not apply a cancelled result even if the evaluator finishes", async () => {
    const pending = deferred<EvaluatedPalette>();

    let signal: AbortSignal | null = null;

    const session = new PaletteSession(async (_input, options) => {
      signal = options.signal;
      return pending.promise;
    });

    const input = snapshot();
    const running = session.apply(input);

    session.cancel();

    expect((signal as AbortSignal | null)?.aborted).toBe(true);

    pending.resolve(result(input));
    await running;

    expect(session.getSnapshot().applied).toBeNull();

    expect(session.getSnapshot().operation.status).toBe("cancelled");
  });

  it("retains an applied result while cancelling a replacement", async () => {
    const pending = deferred<EvaluatedPalette>();

    let calls = 0;

    const session = new PaletteSession(async (input) => {
      calls++;

      return calls === 1 ? result(input) : pending.promise;
    });

    await session.apply(snapshot(0.5));

    const previous = session.getSnapshot().applied;

    const next = snapshot(0.7);
    const running = session.apply(next);

    session.cancel();

    pending.resolve(result(next));
    await running;

    expect(session.getSnapshot().applied).toBe(previous);
    expect(session.getSnapshot().stale).toBe(true);
  });

  it("ignores a superseded operation", async () => {
    const first = deferred<EvaluatedPalette>();
    const second = deferred<EvaluatedPalette>();

    let calls = 0;

    const session = new PaletteSession(async () => {
      calls++;
      return calls === 1 ? first.promise : second.promise;
    });

    const firstInput = snapshot(0.4);
    const secondInput = snapshot(0.7);

    const firstRun = session.apply(firstInput);
    const secondRun = session.apply(secondInput);

    second.resolve(result(secondInput));
    await secondRun;

    first.resolve(result(firstInput));
    await firstRun;

    expect(session.getSnapshot().applied?.snapshot.colorKey).toBe(
      secondInput.colorKey,
    );
  });

  it("marks a finished old request stale after current inputs change", async () => {
    const pending = deferred<EvaluatedPalette>();

    const session = new PaletteSession(async () => pending.promise);

    const started = snapshot(0.5);
    const current = snapshot(0.6);

    const running = session.apply(started);

    session.setExpectedColorKey(current.colorKey);

    pending.resolve(result(started));
    await running;

    expect(session.getSnapshot().operation.status).toBe("completed");

    expect(session.getSnapshot().stale).toBe(true);
  });

  it("can become current again without recalculating", async () => {
    const session = new PaletteSession(async (input) => result(input));

    const applied = snapshot(0.5);

    await session.apply(applied);

    session.setExpectedColorKey(snapshot(0.6).colorKey);
    expect(session.getSnapshot().stale).toBe(true);

    session.setExpectedColorKey(applied.colorKey);
    expect(session.getSnapshot().stale).toBe(false);
  });

  it("does not interrupt a running request for invalid input", async () => {
    const pending = deferred<EvaluatedPalette>();

    const session = new PaletteSession(async () => pending.promise);

    const input = snapshot();
    const running = session.apply(input);

    const invalid: PaletteSnapshot = {
      ...input,
      colors: [],
    };

    await expect(session.apply(invalid)).rejects.toThrow("empty-palette");

    expect(session.getSnapshot().operation.status).toBe("running");

    pending.resolve(result(input));
    await running;

    expect(session.getSnapshot().operation.status).toBe("completed");
  });

  it("clears applied data only explicitly", async () => {
    const session = new PaletteSession(async (input) => result(input));

    await session.apply(snapshot());

    session.clear();

    expect(session.getSnapshot()).toEqual({
      applied: null,
      operation: { status: "idle" },
      stale: false,
    });
  });

  it("supports unsubscribing", async () => {
    const session = new PaletteSession(async (input) => result(input));

    const listener = vi.fn();
    const unsubscribe = session.subscribe(listener);

    unsubscribe();

    await session.apply(snapshot());

    expect(listener).not.toHaveBeenCalled();
  });

  it("does not apply results after disposal", async () => {
    const pending = deferred<EvaluatedPalette>();

    const session = new PaletteSession(async () => pending.promise);

    const input = snapshot();
    const running = session.apply(input);

    session.dispose();

    pending.resolve(result(input));
    await running;

    expect(session.getSnapshot().applied).toBeNull();

    await expect(session.apply(input)).rejects.toThrow(
      "palette-session-disposed",
    );
  });
});
