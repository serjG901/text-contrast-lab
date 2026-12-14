import { describe, expect, it } from "vitest";

import { createSafeStorage } from "./storage";
import type { StoragePort } from "./storage";

function memoryStorage(): StoragePort {
  const values = new Map<string, string>();

  return {
    getItem: (key) => values.get(key) ?? null,

    setItem: (key, value) => {
      values.set(key, value);
    },

    removeItem: (key) => {
      values.delete(key);
    },
  };
}

describe("safe storage", () => {
  it("reads, writes and removes values", () => {
    const port = memoryStorage();
    const storage = createSafeStorage(() => port);

    expect(storage.read("theme")).toEqual({
      ok: true,
      value: null,
    });

    expect(storage.write("theme", "dark").ok).toBe(true);

    expect(storage.read("theme")).toEqual({
      ok: true,
      value: "dark",
    });

    expect(storage.remove("theme").ok).toBe(true);

    expect(storage.read("theme")).toEqual({
      ok: true,
      value: null,
    });
  });

  it("handles failure when obtaining storage", () => {
    const storage = createSafeStorage(() => {
      throw new Error("SecurityError");
    });

    expect(storage.read("key")).toEqual({ ok: false });
    expect(storage.write("key", "value")).toEqual({ ok: false });
    expect(storage.remove("key")).toEqual({ ok: false });
  });

  it("handles individual method failures", () => {
    const storage = createSafeStorage(() => ({
      getItem() {
        throw new Error("read");
      },

      setItem() {
        throw new Error("quota");
      },

      removeItem() {
        throw new Error("remove");
      },
    }));

    expect(storage.read("key").ok).toBe(false);
    expect(storage.write("key", "value").ok).toBe(false);
    expect(storage.remove("key").ok).toBe(false);
  });

  it("does not cache successful access as permanent availability", () => {
    const port = memoryStorage();
    let available = true;

    const storage = createSafeStorage(() => {
      if (!available) throw new Error("Unavailable");
      return port;
    });

    expect(storage.write("key", "value").ok).toBe(true);

    available = false;
    expect(storage.read("key").ok).toBe(false);

    available = true;

    expect(storage.read("key")).toEqual({
      ok: true,
      value: "value",
    });
  });
});
