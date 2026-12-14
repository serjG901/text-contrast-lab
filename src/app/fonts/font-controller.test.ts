import { describe, expect, it, vi } from "vitest";

import { FontController } from "./font-controller";

import type { FontResourcePorts } from "./font-controller";

import type { LoadedLocalFont } from "../../browser/fonts/local-font";

import type { LoadedGoogleFont } from "../../browser/fonts/google-font";

import type { FontChoice } from "../../domain/typography/typography";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;

  const promise = new Promise<T>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });

  return { promise, resolve, reject };
}

function localResult(): LoadedLocalFont {
  return {
    family: "tcl-local-font-1",
    fileName: "Example.woff2",
    fileSize: 100,
    weight: 400,
  };
}

function googleResult(): LoadedGoogleFont {
  return {
    family: "Roboto",
    weight: 400,
    stylesheetURL:
      "https://fonts.googleapis.com/css2?family=Roboto%3Awght%40400&display=swap",
  };
}

function fixture() {
  const local = {
    load: vi.fn(async () => localResult()),
    cancelPending: vi.fn(),
    clear: vi.fn(),
    dispose: vi.fn(),
  };

  const google = {
    load: vi.fn(async () => googleResult()),
    cancelPending: vi.fn(),
    clear: vi.fn(),
    dispose: vi.fn(),
  };

  const applied: FontChoice[] = [];
  const changed = vi.fn();

  const resources: FontResourcePorts = {
    local,
    google,
  };

  const controller = new FontController(
    (choice) => applied.push(choice),
    changed,
    resources,
  );

  return {
    controller,
    local,
    google,
    applied,
    changed,
  };
}

describe("font controller", () => {
  it("does not load anything on construction", () => {
    const test = fixture();

    expect(test.local.load).not.toHaveBeenCalled();
    expect(test.google.load).not.toHaveBeenCalled();

    expect(test.controller.getSnapshot().connected).toBeNull();
  });

  it("applies a successfully loaded local resource", async () => {
    const test = fixture();

    await test.controller.loadLocal({} as File, { weight: 400 });

    expect(test.applied[0]).toMatchObject({
      kind: "local",

      description: {
        fileName: "Example.woff2",
        weight: 400,
      },
    });

    expect(test.controller.bindingFor(test.applied[0])).toEqual({
      kind: "local",
      family: "tcl-local-font-1",
    });
  });

  it("keeps the connected resource if another source fails", async () => {
    const test = fixture();

    await test.controller.loadLocal({} as File, { weight: 400 });

    const localChoice = test.applied[0];

    test.google.load.mockRejectedValueOnce(
      Object.assign(new Error("failed"), {
        code: "stylesheet-failed",
      }),
    );

    await test.controller.loadGoogle({
      family: "Roboto",
      weight: 400,
    });

    expect(test.applied).toHaveLength(1);

    expect(test.controller.bindingFor(localChoice)).toBeDefined();

    expect(test.local.clear).not.toHaveBeenCalled();

    expect(test.controller.getSnapshot().error).toEqual({
      source: "google",
      code: "stylesheet-failed",
    });
  });

  it("releases the previous source after a successful switch", async () => {
    const test = fixture();

    await test.controller.loadLocal({} as File, { weight: 400 });

    test.local.clear.mockClear();

    await test.controller.loadGoogle({
      family: "Roboto",
      weight: 400,
    });

    expect(test.local.clear).toHaveBeenCalledTimes(1);

    const choice = test.applied.at(-1)!;

    expect(choice.kind).toBe("google");

    expect(test.controller.bindingFor(choice)).toEqual({
      kind: "google",
      family: "Roboto",
      requestedWeight: 400,
    });
  });

  it("does not apply a superseded source request", async () => {
    const test = fixture();
    const pending = deferred<LoadedLocalFont>();

    test.local.load.mockImplementationOnce(() => pending.promise);

    const first = test.controller.loadLocal({} as File, { weight: 400 });

    await test.controller.loadGoogle({
      family: "Roboto",
      weight: 400,
    });

    pending.resolve(localResult());
    await first;

    expect(test.applied).toHaveLength(1);
    expect(test.applied[0].kind).toBe("google");
  });

  it("does not apply a cancelled result", async () => {
    const test = fixture();
    const pending = deferred<LoadedGoogleFont>();

    test.google.load.mockImplementationOnce(() => pending.promise);

    const loading = test.controller.loadGoogle({
      family: "Roboto",
      weight: 400,
    });

    test.controller.cancelPending();

    pending.resolve(googleResult());
    await loading;

    expect(test.applied).toHaveLength(0);

    expect(test.controller.getSnapshot().cancelled).toBe("google");
  });

  it("does not reconnect imported metadata after reset", async () => {
    const test = fixture();

    await test.controller.loadGoogle({
      family: "Roboto",
      weight: 400,
    });

    const importedDescription = structuredClone(test.applied[0]);

    test.controller.reset();

    expect(test.controller.bindingFor(importedDescription)).toBeUndefined();

    expect(test.controller.getSnapshot().connected).toBeNull();

    expect(test.google.load).toHaveBeenCalledTimes(1);
  });

  it("releases a resource when accepted typography changes source", async () => {
    const test = fixture();

    await test.controller.loadLocal({} as File, { weight: 400 });

    test.local.clear.mockClear();

    test.controller.reconcile({
      kind: "generic",
      family: "system-ui",
    });

    expect(test.local.clear).toHaveBeenCalledTimes(1);
    expect(test.controller.getSnapshot().connected).toBeNull();
  });

  it("does not release an unchanged connected source", async () => {
    const test = fixture();

    await test.controller.loadLocal({} as File, { weight: 400 });

    test.local.clear.mockClear();

    test.controller.reconcile(structuredClone(test.applied[0]));

    expect(test.local.clear).not.toHaveBeenCalled();
  });

  it("releases both resource owners on dispose", () => {
    const test = fixture();

    test.controller.dispose();
    test.controller.dispose();

    expect(test.local.dispose).toHaveBeenCalledTimes(1);
    expect(test.google.dispose).toHaveBeenCalledTimes(1);
  });
});
