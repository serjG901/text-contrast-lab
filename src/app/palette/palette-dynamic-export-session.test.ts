import { describe, expect, it, vi } from "vitest";

import { opaque, parseHex } from "../../domain/colors/srgb";

import { createExperiment } from "../../domain/experiment/configuration";

import { createPalette } from "../../domain/palette/palette";

import { createPaletteSnapshot } from "../../domain/palette/palette-snapshot";

import type { EvaluatedPalette } from "../../browser/palette/evaluate-palette";

import type {
  ExportVerificationReport,
  VerifiableExport,
} from "../../browser/verification/verify-export";

import { PaletteDynamicExportSession } from "./palette-dynamic-export-session";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;

  const promise = new Promise<T>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });

  return { promise, resolve, reject };
}

/**
 * Minimal applied-result fixture.
 *
 * Dynamic generation uses snapshot conditions and declared sources,
 * not batch observations. Therefore rows are intentionally absent.
 * This fixture must not be used for palette-analysis tests.
 */
function evaluation(pinned = false): EvaluatedPalette {
  const initial = createExperiment(
    {
      label: "Fixture",
      text: "Fixture text.",
    },
    opaque([0.2, 0.3, 0.4]),
  );

  const configuration = {
    ...initial,

    textPolicy: "recalculate" as const,

    pinned: pinned
      ? {
          ...initial.current,

          model: {
            ...initial.current.model,
            threshold: 0.7,
          },
        }
      : null,
  };

  const colors = createPalette({
    kind: "custom",

    colors: [
      {
        id: "first",
        name: "First",
        input: parseHex("#2080df80"),
      },
      {
        id: "second",
        name: "Second",
        input: parseHex("#df2080"),
      },
    ],
  });

  return {
    version: 1,
    runtime: "tcl-palette-css",
    runtimeVersion: 1,

    snapshot: createPaletteSnapshot(configuration, colors),

    columns: pinned
      ? [{ id: "native" }, { id: "current" }, { id: "pinned" }]
      : [{ id: "native" }, { id: "current" }],

    rows: [],

    environment: {
      userAgent: "dynamic-session-test-fixture",
    },
  };
}

function report(artifact: VerifiableExport): ExportVerificationReport {
  return {
    version: 1,

    format: artifact.format,
    source: artifact.source,
    generatorVersion: artifact.generatorVersion,

    environment: {
      userAgent: "verification-test-fixture",
    },

    status: "completed",

    checks: [
      {
        state: "default",
        status: "matches",

        expectedBackground: "fixture-background",
        actualBackgrounds: ["fixture-background", "fixture-background"],

        expectedForeground: "fixture-foreground",
        actualForegrounds: ["fixture-foreground", "fixture-foreground"],

        backgroundMatches: true,
        foregroundMatches: true,

        foregroundMaxChannelDifference: 0,
      },
    ],
  };
}

function generated(session: PaletteDynamicExportSession) {
  const generation = session.getSnapshot().generation;

  if (generation.status !== "ready") {
    throw new Error("Expected generated artifact");
  }

  return generation.value;
}

function sessionWithVerifier() {
  const verify = vi.fn(async (artifact: VerifiableExport) => report(artifact));

  const session = new PaletteDynamicExportSession(opaque([1, 1, 1]), {
    verify,
  });

  return { session, verify };
}

describe("palette dynamic export session", () => {
  it("starts without an evaluation or generated artifact", () => {
    const { session } = sessionWithVerifier();

    expect(session.getSnapshot()).toEqual({
      hasEvaluation: false,
      availableSources: [],

      settings: {
        source: "current",
        format: "css-color-class",
        colorId: null,
        fallback: opaque([1, 1, 1]),
      },

      generation: { status: "idle" },
      verification: { status: "not-verified" },
      verificationAllowed: true,
    });

    session.dispose();
  });

  it("does not generate or verify without an evaluation", async () => {
    const { session, verify } = sessionWithVerifier();

    session.prepare();
    await session.verify();

    expect(session.getSnapshot().generation.status).toBe("idle");

    expect(verify).not.toHaveBeenCalled();

    session.dispose();
  });

  it("selects the first full-set row without generating automatically", () => {
    const { session } = sessionWithVerifier();

    session.setEvaluation(evaluation());

    expect(session.getSnapshot().settings.colorId).toBe("first");

    expect(session.getSnapshot().generation.status).toBe("idle");

    session.dispose();
  });

  it("generates the selected applied row and source", () => {
    const { session } = sessionWithVerifier();
    const applied = evaluation(true);

    session.setEvaluation(applied);

    session.setSettings({
      source: "pinned",
      colorId: "second",
    });

    session.prepare();

    const value = generated(session);

    expect(value.row.colorId).toBe("second");
    expect(value.row.ordinal).toBe(2);

    expect(value.artifact.source).toBe("pinned");

    expect(value.configuration.scene.background).toEqual(
      applied.snapshot.colors[1].input,
    );

    expect(value.configuration.pinned).toEqual(
      applied.snapshot.configuration.pinned,
    );

    expect(session.getSnapshot().verification.status).toBe("not-verified");

    session.dispose();
  });

  it("preserves generation when the same evaluation object is supplied", () => {
    const { session } = sessionWithVerifier();
    const applied = evaluation();

    session.setEvaluation(applied);
    session.setSettings({ colorId: "second" });
    session.prepare();

    const previous = generated(session);

    session.setEvaluation(applied);

    expect(generated(session)).toBe(previous);
    expect(session.getSnapshot().settings.colorId).toBe("second");

    session.dispose();
  });

  it("resets the row for a new result but preserves preferences", () => {
    const { session } = sessionWithVerifier();

    session.setEvaluation(evaluation(true));

    session.setSettings({
      source: "native",
      format: "css-color-functions",
      colorId: "second",
      fallback: opaque([0.2, 0.4, 0.6]),
    });

    session.prepare();

    session.setEvaluation(evaluation());

    expect(session.getSnapshot().settings).toEqual({
      source: "native",
      format: "css-color-functions",
      colorId: "first",
      fallback: opaque([0.2, 0.4, 0.6]),
    });

    expect(session.getSnapshot().generation.status).toBe("idle");

    expect(session.getSnapshot().verification.status).toBe("not-verified");

    session.dispose();
  });

  it("falls back to current when pinned is absent from the new result", () => {
    const { session } = sessionWithVerifier();

    session.setEvaluation(evaluation(true));
    session.setSettings({ source: "pinned" });

    session.setEvaluation(evaluation());

    expect(session.getSnapshot().settings.source).toBe("current");

    session.dispose();
  });

  it("rejects unavailable rows and sources without changing state", () => {
    const { session } = sessionWithVerifier();

    session.setEvaluation(evaluation());
    session.prepare();

    const before = session.getSnapshot();

    expect(() => session.setSettings({ source: "pinned" })).toThrow(
      "dynamic-export-source-unavailable",
    );

    expect(() => session.setSettings({ colorId: "missing" })).toThrow(
      "dynamic-export-row-unavailable",
    );

    expect(session.getSnapshot()).toEqual(before);

    session.dispose();
  });

  it("rejects invalid settings and transparent fallback", () => {
    const { session } = sessionWithVerifier();

    session.setEvaluation(evaluation());

    const before = session.getSnapshot();

    expect(() =>
      session.setSettings({
        format: "invalid" as "css-color-class",
      }),
    ).toThrow("invalid-dynamic-export-settings");

    expect(() =>
      session.setSettings({
        fallback: {
          space: "srgb",
          channels: [1, 1, 1],
          alpha: 0.5,
        } as unknown as ReturnType<typeof opaque>,
      }),
    ).toThrow("opaque-required");

    expect(session.getSnapshot()).toEqual(before);

    session.dispose();
  });

  it("does not invalidate generation for unchanged settings", () => {
    const { session } = sessionWithVerifier();

    session.setEvaluation(evaluation());
    session.prepare();

    const previous = generated(session);

    session.setSettings({
      source: "current",
      fallback: opaque([1, 1, 1]),
    });

    expect(generated(session)).toBe(previous);

    session.dispose();
  });

  it("verifies an independent copy of the exact artifact and configuration", async () => {
    const applied = evaluation();

    const verify = vi.fn(
      async (
        artifact: VerifiableExport,
        configuration: ReturnType<typeof createExperiment>,
        signal: AbortSignal,
      ) => {
        expect(signal.aborted).toBe(false);

        expect(configuration.scene.background).toEqual(
          applied.snapshot.colors[1].input,
        );

        return report(artifact);
      },
    );

    const session = new PaletteDynamicExportSession(opaque([1, 1, 1]), {
      verify,
    });

    session.setEvaluation(applied);
    session.setSettings({ colorId: "second" });
    session.prepare();

    const value = generated(session);

    await session.verify();

    expect(verify).toHaveBeenCalledTimes(1);

    const [capturedArtifact, capturedConfiguration] = verify.mock.calls[0];

    expect(capturedArtifact).toEqual(value.artifact);
    expect(capturedArtifact).not.toBe(value.artifact);

    expect(capturedConfiguration).toEqual(value.configuration);

    expect(capturedConfiguration).not.toBe(value.configuration);

    expect(session.getSnapshot().verification.status).toBe("completed");

    session.dispose();
  });

  it("publishes running status and prevents duplicate verification", async () => {
    const pending = deferred<ExportVerificationReport>();

    const verify = vi.fn(async () => pending.promise);

    const session = new PaletteDynamicExportSession(opaque([1, 1, 1]), {
      verify,
    });

    session.setEvaluation(evaluation());
    session.prepare();

    const value = generated(session);

    const running = session.verify();

    expect(session.getSnapshot().verification.status).toBe("running");

    await session.verify();

    expect(verify).toHaveBeenCalledTimes(1);

    pending.resolve(report(value.artifact));
    await running;

    expect(session.getSnapshot().verification.status).toBe("completed");

    session.dispose();
  });

  it("ignores a late report after settings change", async () => {
    const pending = deferred<ExportVerificationReport>();

    let capturedSignal: AbortSignal | null = null;

    const session = new PaletteDynamicExportSession(opaque([1, 1, 1]), {
      verify: async (_artifact, _configuration, signal) => {
        capturedSignal = signal;
        return pending.promise;
      },
    });

    session.setEvaluation(evaluation());
    session.prepare();

    const previous = generated(session);
    const running = session.verify();

    session.setSettings({ colorId: "second" });

    expect((capturedSignal as AbortSignal | null)?.aborted).toBe(true);

    pending.resolve(report(previous.artifact));
    await running;

    expect(session.getSnapshot().generation.status).toBe("idle");

    expect(session.getSnapshot().verification.status).toBe("not-verified");

    session.dispose();
  });

  it("does not attach an old report to a newly generated artifact", async () => {
    const pending = deferred<ExportVerificationReport>();

    const session = new PaletteDynamicExportSession(opaque([1, 1, 1]), {
      verify: async () => pending.promise,
    });

    session.setEvaluation(evaluation());
    session.prepare();

    const previous = generated(session);
    const running = session.verify();

    session.setSettings({
      format: "css-color-functions",
    });

    session.prepare();

    const latest = generated(session);

    expect(latest).not.toBe(previous);

    pending.resolve(report(previous.artifact));
    await running;

    expect(generated(session)).toBe(latest);

    expect(session.getSnapshot().verification.status).toBe("not-verified");

    session.dispose();
  });

  it("cancels verification when a new applied result arrives", async () => {
    const pending = deferred<ExportVerificationReport>();

    const session = new PaletteDynamicExportSession(opaque([1, 1, 1]), {
      verify: async () => pending.promise,
    });

    session.setEvaluation(evaluation());
    session.prepare();

    const previous = generated(session);
    const running = session.verify();

    session.setEvaluation(evaluation());

    pending.resolve(report(previous.artifact));
    await running;

    expect(session.getSnapshot().generation.status).toBe("idle");

    expect(session.getSnapshot().verification.status).toBe("not-verified");

    session.dispose();
  });

  it("disables verification without removing generated code", async () => {
    const { session, verify } = sessionWithVerifier();

    session.setEvaluation(evaluation());
    session.prepare();

    const previous = generated(session);

    session.setVerificationAllowed(false);

    await session.verify();

    expect(verify).not.toHaveBeenCalled();
    expect(generated(session)).toBe(previous);

    expect(session.getSnapshot().verificationAllowed).toBe(false);

    session.dispose();
  });

  it("aborts a running check when verification becomes unavailable", async () => {
    const pending = deferred<ExportVerificationReport>();

    let capturedSignal: AbortSignal | null = null;

    const session = new PaletteDynamicExportSession(opaque([1, 1, 1]), {
      verify: async (_artifact, _configuration, signal) => {
        capturedSignal = signal;
        return pending.promise;
      },
    });

    session.setEvaluation(evaluation());
    session.prepare();

    const previous = generated(session);
    const running = session.verify();

    session.setVerificationAllowed(false);

    expect((capturedSignal as AbortSignal | null)?.aborted).toBe(true);

    pending.resolve(report(previous.artifact));
    await running;

    expect(generated(session)).toBe(previous);

    expect(session.getSnapshot().verification.status).toBe("not-verified");

    session.setVerificationAllowed(true);

    expect(session.getSnapshot().verification.status).toBe("not-verified");

    session.dispose();
  });

  it("records verifier failure without deleting the generated artifact", async () => {
    const session = new PaletteDynamicExportSession(opaque([1, 1, 1]), {
      verify: async () => {
        throw new Error("Fixture failure");
      },
    });

    session.setEvaluation(evaluation());
    session.prepare();

    const previous = generated(session);

    await session.verify();

    expect(generated(session)).toBe(previous);

    expect(session.getSnapshot().verification).toEqual({
      status: "error",
    });

    session.dispose();
  });

  it("preserves report contents without declaring them successful", async () => {
    const session = new PaletteDynamicExportSession(opaque([1, 1, 1]), {
      verify: async (artifact) => {
        const base = report(artifact);

        return {
          ...base,

          checks: base.checks.map((check) => ({
            ...check,
            status: "differs",
            foregroundMatches: false,
            foregroundMaxChannelDifference: 0.1,
          })),
        };
      },
    });

    session.setEvaluation(evaluation());
    session.prepare();

    await session.verify();

    const verification = session.getSnapshot().verification;

    if (verification.status !== "completed") {
      throw new Error("Expected completed verification");
    }

    expect(verification.report.checks[0].status).toBe("differs");

    session.dispose();
  });

  it("ignores a report after disposal", async () => {
    const pending = deferred<ExportVerificationReport>();

    const session = new PaletteDynamicExportSession(opaque([1, 1, 1]), {
      verify: async () => pending.promise,
    });

    session.setEvaluation(evaluation());
    session.prepare();

    const previous = generated(session);
    const running = session.verify();

    session.dispose();

    pending.resolve(report(previous.artifact));
    await running;

    expect(session.getSnapshot().generation.status).toBe("idle");

    expect(session.getSnapshot().verification.status).toBe("not-verified");

    await expect(session.verify()).rejects.toThrow(
      "palette-dynamic-export-session-disposed",
    );
  });

  it("supports unsubscribing", () => {
    const { session } = sessionWithVerifier();

    let notifications = 0;

    const unsubscribe = session.subscribe(() => {
      notifications += 1;
    });

    session.setEvaluation(evaluation());

    expect(notifications).toBe(1);

    unsubscribe();

    session.prepare();

    expect(notifications).toBe(1);

    session.dispose();
  });

  it("returns independent fallback coordinates", () => {
    const fallback = opaque([0.2, 0.4, 0.6]);

    const session = new PaletteDynamicExportSession(fallback);

    const first = session.getSnapshot();
    const second = session.getSnapshot();

    expect(first.settings.fallback).toEqual(fallback);

    expect(first.settings.fallback).not.toBe(fallback);

    expect(first.settings.fallback.channels).not.toBe(
      second.settings.fallback.channels,
    );

    session.dispose();
  });
});
