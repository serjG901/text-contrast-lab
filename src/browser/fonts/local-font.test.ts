import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LocalFontResource, MAX_LOCAL_FONT_BYTES } from "./local-font";

interface Deferred {
  readonly promise: Promise<void>;
  resolve(): void;
  reject(reason?: unknown): void;
}

function deferred(): Deferred {
  let resolve!: () => void;
  let reject!: (reason?: unknown) => void;

  const promise = new Promise<void>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });

  return { promise, resolve, reject };
}

function file(name = "example.woff2", size = 100): File {
  return {
    name,
    size,

    arrayBuffer: async () => new ArrayBuffer(size),
  } as File;
}

const loadQueue: Deferred[] = [];

class FakeFontFace {
  constructor(
    readonly family: string,
    readonly source: ArrayBuffer,
    readonly descriptors: FontFaceDescriptors,
  ) {}

  async load(): Promise<FakeFontFace> {
    const pending = loadQueue.shift();

    if (pending) {
      await pending.promise;
    }

    return this;
  }
}

let registered: Set<FontFace>;

beforeEach(() => {
  registered = new Set();
  loadQueue.length = 0;

  vi.stubGlobal("FontFace", FakeFontFace);

  vi.stubGlobal("document", {
    fonts: {
      add(face: FontFace) {
        registered.add(face);
      },

      delete(face: FontFace) {
        return registered.delete(face);
      },
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("local font resource", () => {
  it("registers a successfully loaded font", async () => {
    const resource = new LocalFontResource();

    const result = await resource.load(file(), { weight: 400 });

    expect(result.family).toMatch(/^tcl-local-font-/u);
    expect(result.fileName).toBe("example.woff2");
    expect(result.weight).toBe(400);

    expect(registered.size).toBe(1);
    expect(resource.current).toEqual(result);

    resource.dispose();
  });

  it("replaces the previous resource after successful loading", async () => {
    const resource = new LocalFontResource();

    const first = await resource.load(file("first.woff2"), { weight: 400 });

    const second = await resource.load(file("second.woff2"), { weight: 500 });

    expect(second.family).not.toBe(first.family);
    expect(registered.size).toBe(1);
    expect(resource.current?.fileName).toBe("second.woff2");

    resource.dispose();
  });

  it("retains the previous font if a new font fails", async () => {
    const resource = new LocalFontResource();

    await resource.load(file("first.woff2"), { weight: 400 });

    const pending = deferred();
    loadQueue.push(pending);

    const next = resource.load(file("broken.woff2"), { weight: 400 });

    pending.reject(new Error("Invalid font"));

    await expect(next).rejects.toThrow("load-failed");

    expect(resource.current?.fileName).toBe("first.woff2");
    expect(registered.size).toBe(1);

    resource.dispose();
  });

  it("does not apply a superseded load", async () => {
    const resource = new LocalFontResource();

    const pending = deferred();
    loadQueue.push(pending);

    const first = resource.load(file("slow.woff2"), { weight: 400 });

    /*
     * Allow the first operation to reach FontFace.load().
     */
    await Promise.resolve();

    const second = await resource.load(file("newer.woff2"), { weight: 500 });

    pending.resolve();

    await expect(first).rejects.toThrow("superseded");

    expect(resource.current?.family).toBe(second.family);
    expect(registered.size).toBe(1);

    resource.dispose();
  });

  it("cancels a pending result without removing the active font", async () => {
    const resource = new LocalFontResource();

    await resource.load(file("active.woff2"), { weight: 400 });

    const pending = deferred();
    loadQueue.push(pending);

    const next = resource.load(file("pending.woff2"), { weight: 400 });

    await Promise.resolve();

    resource.cancelPending();
    pending.resolve();

    await expect(next).rejects.toThrow("superseded");

    expect(resource.current?.fileName).toBe("active.woff2");
    expect(registered.size).toBe(1);

    resource.dispose();
  });

  it("removes the active face on clear", async () => {
    const resource = new LocalFontResource();

    await resource.load(file(), { weight: 400 });
    resource.clear();

    expect(resource.current).toBeNull();
    expect(registered.size).toBe(0);

    resource.dispose();
  });

  it("removes resources on dispose and rejects later loading", async () => {
    const resource = new LocalFontResource();

    await resource.load(file(), { weight: 400 });
    resource.dispose();

    expect(registered.size).toBe(0);

    await expect(resource.load(file(), { weight: 400 })).rejects.toThrow(
      "disposed",
    );
  });

  it("accepts an explicitly supplied variable weight range", async () => {
    const resource = new LocalFontResource();

    const result = await resource.load(file(), { weight: [100, 900] });

    expect(result.weight).toEqual([100, 900]);

    const registeredFace = [...registered][0] as unknown as FakeFontFace;

    expect(registeredFace.descriptors.weight).toBe("100 900");

    resource.dispose();
  });

  it.each([
    { weight: 99 },
    { weight: 901 },
    { weight: [900, 100] as const },
    { weight: [100, Number.NaN] as const },
  ])("rejects invalid weight metadata: $weight", async (options) => {
    const resource = new LocalFontResource();

    await expect(resource.load(file(), options)).rejects.toThrow(
      "invalid-weight",
    );
  });

  it("rejects an empty file", async () => {
    const resource = new LocalFontResource();

    await expect(
      resource.load(file("empty.woff2", 0), { weight: 400 }),
    ).rejects.toThrow("empty-file");
  });

  it("rejects a file above the application limit", async () => {
    const resource = new LocalFontResource();

    await expect(
      resource.load(file("large.woff2", MAX_LOCAL_FONT_BYTES + 1), {
        weight: 400,
      }),
    ).rejects.toThrow("too-large");
  });

  it("rejects unsupported filename extensions", async () => {
    const resource = new LocalFontResource();

    await expect(
      resource.load(file("example.txt"), { weight: 400 }),
    ).rejects.toThrow("unsupported-file");
  });
});
