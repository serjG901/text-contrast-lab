import { describe, expect, it } from "vitest";

import { opaque, parseHex } from "../../domain/colors/srgb";

import { createExperiment } from "../../domain/experiment/configuration";

import { evaluateWCAG2 } from "../../domain/metrics/wcag2";

import { createPalette } from "../../domain/palette/palette";

import { createPaletteSnapshot } from "../../domain/palette/palette-snapshot";

import type { State } from "../../domain/scene/scene";

import type { CSSStateResult } from "../../browser/color-execution/scene-runtime";

import type { EvaluatedPalette } from "../../browser/palette/evaluate-palette";

import type { ExportNameDependencies } from "../../exporters/palette/export-names";

import { PaletteExportSession } from "./palette-export-session";

function deferred() {
  let resolve!: () => void;

  const promise = new Promise<void>((accept) => {
    resolve = accept;
  });

  return { promise, resolve };
}

function success(state: State): CSSStateResult {
  const background = opaque([0.5, 0.6, 0.7]);
  const foreground = opaque([0, 0, 0]);

  return {
    status: "ok",
    source: "css",

    state,
    selectionState: "default",

    branch: "dark",
    background,
    foreground,

    serialized: "test-fixture",

    observed: {
      background: "test-fixture",
      branch: "test-fixture",
      foreground: "test-fixture",
    },

    metrics: {
      wcag2: evaluateWCAG2({
        background,
        foreground,
      }),
    },
  };
}

function evaluation(
  options: {
    imported?: boolean;
    incomplete?: boolean;
    pinned?: boolean;
  } = {},
): EvaluatedPalette {
  const initial = createExperiment(
    {
      label: "Fixture",
      text: "Fixture text",
    },
    opaque([1, 1, 1]),
  );

  const configuration = {
    ...initial,
    textPolicy: "preserve-default" as const,

    pinned: options.pinned ? structuredClone(initial.current) : null,
  };

  const colors = createPalette({
    kind: "custom",

    colors: [
      {
        id: "first",
        name: "First",
        input: parseHex("#2080df80"),

        ...(options.imported ? { path: ["brand", "first"] } : {}),
      },

      {
        id: "second",
        name: "Second",
        input: parseHex("#df2080"),

        ...(options.imported ? { path: ["brand", "second"] } : {}),
      },
    ],
  });

  const states = (incomplete: boolean): Record<State, CSSStateResult> => ({
    default: success("default"),

    hover: incomplete
      ? {
          status: "unsupported",
          state: "hover",
          selectionState: "default",
          serialized: [],
        }
      : success("hover"),

    active: success("active"),
  });

  return {
    version: 1,
    runtime: "tcl-palette-css",
    runtimeVersion: 1,

    snapshot: createPaletteSnapshot(configuration, colors),

    columns: options.pinned
      ? [{ id: "native" }, { id: "current" }, { id: "pinned" }]
      : [{ id: "native" }, { id: "current" }],

    rows: colors.map((color, index) => ({
      colorId: color.id,

      columns: {
        native: states(false),

        current: states(options.incomplete === true && index === 0),

        ...(options.pinned ? { pinned: states(false) } : {}),
      },
    })),

    environment: {
      userAgent: "export-session-test-fixture",
    },
  };
}

/*
 * Deliberately artificial digest for lifecycle tests.
 * Real SHA-256 and canonical encoding are tested by export-names.
 *
 * Fixture readable bases differ, so this constant digest does not
 * cause a final-name collision in these tests.
 */
const immediateDigest: ExportNameDependencies = {
  sha256: async () => new Uint8Array(32),
};

function readyOperation(session: PaletteExportSession) {
  const operation = session.getSnapshot().operation;

  if (operation.status !== "ready") {
    throw new Error(`Expected ready export: ${JSON.stringify(operation)}`);
  }

  return operation;
}

describe("palette export session", () => {
  it("starts without an applied result or artifact", () => {
    const session = new PaletteExportSession();

    expect(session.getSnapshot()).toEqual({
      hasEvaluation: false,

      settings: {
        source: "current",
        content: "background-and-text",
        format: "css",
        includeReferences: false,
      },

      availableSources: [],
      exportKeys: [],
      partialConfirmed: false,
      operation: { status: "idle" },
    });

    session.dispose();
  });

  it("does not prepare without an applied result", async () => {
    const session = new PaletteExportSession();

    await session.prepare();

    expect(session.getSnapshot().operation).toEqual({
      status: "idle",
    });

    session.dispose();
  });

  it("prepares CSS only after an explicit request", async () => {
    const session = new PaletteExportSession();

    session.setEvaluation(evaluation());

    expect(session.getSnapshot().operation.status).toBe("idle");

    const pending = session.prepare();

    expect(session.getSnapshot().operation.status).toBe("preparing");

    await pending;

    const operation = readyOperation(session);

    expect(operation.artifact.kind).toBe("css");

    session.dispose();
  });

  it("defaults to text for a fully path-based palette", () => {
    const session = new PaletteExportSession(immediateDigest);

    session.setEvaluation(evaluation({ imported: true }));

    expect(session.getSnapshot().settings.content).toBe("text");

    session.dispose();
  });

  it("defaults to backgrounds and text for mixed provenance", () => {
    const session = new PaletteExportSession();

    const input = evaluation({ imported: true });

    session.setEvaluation({
      ...input,

      snapshot: {
        ...input.snapshot,

        colors: input.snapshot.colors.map((color, index) => {
          if (index === 0) return color;

          const { path: _path, ...withoutPath } = color;
          return withoutPath;
        }),
      },
    });

    expect(session.getSnapshot().settings.content).toBe("background-and-text");

    session.dispose();
  });

  it("retains an explicit content preference across new results", () => {
    const session = new PaletteExportSession();

    /*
     * Even selecting the current default counts as an explicit
     * preference and prevents later automatic replacement.
     */
    session.setSettings({
      content: "background-and-text",
    });

    session.setEvaluation(evaluation({ imported: true }));

    expect(session.getSnapshot().settings.content).toBe("background-and-text");

    session.dispose();
  });

  it("preserves state when the same evaluation object is supplied", async () => {
    const session = new PaletteExportSession(immediateDigest);

    const input = evaluation();

    session.setEvaluation(input);

    session.setExportKey("first", "project.first");

    await session.prepare();

    const artifact = readyOperation(session).artifact;

    session.setEvaluation(input);

    expect(session.getSnapshot().exportKeys).toEqual([
      {
        colorId: "first",
        value: "project.first",
      },
    ]);

    expect(readyOperation(session).artifact).toBe(artifact);

    session.dispose();
  });

  it("resets keys and artifacts for a new result but retains preferences", async () => {
    const session = new PaletteExportSession(immediateDigest);

    session.setEvaluation(evaluation());

    session.setSettings({
      format: "json",
      content: "text",
      includeReferences: true,
      source: "native",
    });

    session.setExportKey("first", "project.first");

    await session.prepare();

    session.setEvaluation(evaluation());

    const state = session.getSnapshot();

    expect(state.settings).toEqual({
      format: "json",
      content: "text",
      includeReferences: true,
      source: "native",
    });

    expect(state.exportKeys).toEqual([]);
    expect(state.partialConfirmed).toBe(false);
    expect(state.operation.status).toBe("idle");

    session.dispose();
  });

  it("falls back to current when the applied pinned source disappears", () => {
    const session = new PaletteExportSession();

    session.setEvaluation(evaluation({ pinned: true }));

    session.setSettings({ source: "pinned" });

    session.setEvaluation(evaluation());

    expect(session.getSnapshot().settings.source).toBe("current");

    expect(session.getSnapshot().availableSources).toEqual([
      "native",
      "current",
    ]);

    session.dispose();
  });

  it("rejects unavailable sources without changing state", () => {
    const session = new PaletteExportSession();

    session.setEvaluation(evaluation());

    const before = session.getSnapshot();

    expect(() => session.setSettings({ source: "pinned" })).toThrow(
      "palette-export-source-unavailable",
    );

    expect(session.getSnapshot()).toEqual(before);

    session.dispose();
  });

  it("rejects invalid settings before changing the current state", () => {
    const session = new PaletteExportSession();

    session.setEvaluation(evaluation());

    const before = session.getSnapshot();

    expect(() =>
      session.setSettings({
        format: "invalid" as "css",
      }),
    ).toThrow("invalid-palette-export-settings");

    expect(session.getSnapshot()).toEqual(before);

    session.dispose();
  });

  it("keeps invalid key drafts for correction and reports naming errors", async () => {
    const session = new PaletteExportSession();

    session.setEvaluation(evaluation());

    session.setExportKey("first", " invalid key");

    expect(session.getSnapshot().exportKeys).toEqual([
      {
        colorId: "first",
        value: " invalid key",
      },
    ]);

    await session.prepare();

    const operation = session.getSnapshot().operation;

    expect(operation.status).toBe("error");

    if (operation.status !== "error" || operation.kind !== "naming") {
      throw new Error("Expected naming error");
    }

    expect(operation.errors).toEqual([
      {
        code: "invalid-export-key",
        colorIds: ["first"],
      },
    ]);

    session.dispose();
  });

  it("removes an override explicitly with undefined", () => {
    const session = new PaletteExportSession();

    session.setEvaluation(evaluation());

    session.setExportKey("first", "project.first");
    session.setExportKey("first", undefined);

    expect(session.getSnapshot().exportKeys).toEqual([]);

    session.dispose();
  });

  it("rejects a key for an unknown row", () => {
    const session = new PaletteExportSession();

    session.setEvaluation(evaluation());

    expect(() => session.setExportKey("missing", "project.first")).toThrow(
      "unknown-palette-export-row",
    );

    session.dispose();
  });

  it("requires review before authorizing a partial export", () => {
    const session = new PaletteExportSession();

    session.setEvaluation(evaluation({ incomplete: true }));

    expect(() => session.confirmPartial(true)).toThrow(
      "partial-confirmation-without-review",
    );

    expect(session.getSnapshot().partialConfirmed).toBe(false);

    session.dispose();
  });

  it("prepares partial CSS only after review and explicit consent", async () => {
    const session = new PaletteExportSession();

    session.setEvaluation(evaluation({ incomplete: true }));

    await session.prepare();

    const blocked = session.getSnapshot().operation;

    expect(blocked.status).toBe("blocked");

    if (blocked.status !== "blocked") {
      throw new Error("Expected blocked export");
    }

    expect(blocked.reason).toBe("partial-confirmation-required");

    expect(blocked.excluded.map((row) => row.colorId)).toEqual(["first"]);

    session.confirmPartial(true);

    expect(session.getSnapshot().operation.status).toBe("idle");

    await session.prepare();

    const operation = readyOperation(session);

    if (operation.artifact.kind !== "css") {
      throw new Error("Expected CSS artifact");
    }

    expect(operation.artifact.artifact.mapping.selection.partial).toBe(true);

    expect(
      operation.artifact.artifact.mapping.rows.map((row) => row.colorId),
    ).toEqual(["second"]);

    session.dispose();
  });

  it("resets partial consent when export settings change", async () => {
    const session = new PaletteExportSession();

    session.setEvaluation(evaluation({ incomplete: true }));

    await session.prepare();
    session.confirmPartial(true);

    session.setSettings({ content: "text" });

    expect(session.getSnapshot().partialConfirmed).toBe(false);

    await session.prepare();

    const operation = session.getSnapshot().operation;

    expect(operation.status).toBe("blocked");

    session.dispose();
  });

  it("resets partial consent when a key changes", async () => {
    const session = new PaletteExportSession();

    session.setEvaluation(evaluation({ incomplete: true }));

    await session.prepare();
    session.confirmPartial(true);

    session.setExportKey("first", "invalid key");

    expect(session.getSnapshot().partialConfirmed).toBe(false);

    expect(session.getSnapshot().operation.status).toBe("idle");

    session.dispose();
  });

  it("exports JSON with unavailable states without partial consent", async () => {
    const session = new PaletteExportSession();

    session.setEvaluation(evaluation({ incomplete: true }));

    session.setSettings({ format: "json" });

    await session.prepare();

    const operation = readyOperation(session);

    if (operation.artifact.kind !== "json") {
      throw new Error("Expected JSON artifact");
    }

    expect(operation.artifact.artifact.document.rows).toHaveLength(2);

    expect(
      operation.artifact.artifact.document.rows[0].states.hover.text.status,
    ).toBe("unsupported");

    expect(session.getSnapshot().partialConfirmed).toBe(false);

    session.dispose();
  });

  it("invalidates an artifact when settings change", async () => {
    const session = new PaletteExportSession();

    session.setEvaluation(evaluation());

    await session.prepare();

    readyOperation(session);

    session.setSettings({ format: "json" });

    expect(session.getSnapshot().operation).toEqual({
      status: "idle",
    });

    session.dispose();
  });

  it("ignores an old preparation after a newer one succeeds", async () => {
    const gate = deferred();
    let calls = 0;

    const session = new PaletteExportSession({
      sha256: async () => {
        calls += 1;

        if (calls === 1) {
          await gate.promise;
        }

        return new Uint8Array(32);
      },
    });

    session.setEvaluation(evaluation({ imported: true }));

    const oldPreparation = session.prepare();

    expect(session.getSnapshot().operation.status).toBe("preparing");

    session.setSettings({ format: "json" });

    await session.prepare();

    const latestArtifact = readyOperation(session).artifact;

    expect(latestArtifact.kind).toBe("json");

    gate.resolve();
    await oldPreparation;

    expect(readyOperation(session).artifact).toBe(latestArtifact);

    session.dispose();
  });

  it("ignores completion after the applied result is removed", async () => {
    const gate = deferred();

    const session = new PaletteExportSession({
      sha256: async () => {
        await gate.promise;
        return new Uint8Array(32);
      },
    });

    session.setEvaluation(evaluation({ imported: true }));

    const running = session.prepare();

    session.setEvaluation(null);

    gate.resolve();
    await running;

    expect(session.getSnapshot().hasEvaluation).toBe(false);

    expect(session.getSnapshot().operation).toEqual({
      status: "idle",
    });

    session.dispose();
  });

  it("ignores completion after disposal", async () => {
    const gate = deferred();

    const session = new PaletteExportSession({
      sha256: async () => {
        await gate.promise;
        return new Uint8Array(32);
      },
    });

    session.setEvaluation(evaluation({ imported: true }));

    const running = session.prepare();

    session.dispose();

    gate.resolve();
    await running;

    expect(session.getSnapshot().operation).toEqual({
      status: "idle",
    });

    await expect(session.prepare()).rejects.toThrow(
      "palette-export-session-disposed",
    );
  });

  it("supports unsubscribing from updates", () => {
    const session = new PaletteExportSession();

    let notifications = 0;

    const unsubscribe = session.subscribe(() => {
      notifications += 1;
    });

    session.setEvaluation(evaluation());

    expect(notifications).toBe(1);

    unsubscribe();

    session.setSettings({ format: "json" });

    expect(notifications).toBe(1);

    session.dispose();
  });

  it("returns independent settings and key lists", () => {
    const session = new PaletteExportSession();

    session.setEvaluation(evaluation());
    session.setExportKey("first", "project.first");

    const first = session.getSnapshot();
    const second = session.getSnapshot();

    expect(first.settings).toEqual(second.settings);
    expect(first.settings).not.toBe(second.settings);

    expect(first.exportKeys).toEqual(second.exportKeys);
    expect(first.exportKeys).not.toBe(second.exportKeys);

    expect(first.exportKeys[0]).not.toBe(second.exportKeys[0]);

    session.dispose();
  });
});
