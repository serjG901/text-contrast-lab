import { describe, expect, it, vi } from "vitest";

import { createPaletteExportNames } from "./export-names";

import type {
  ExportNameDependencies,
  ExportNameInput,
  ExportNamesReport,
} from "./export-names";

/*
 * Capture before tests temporarily replace globalThis.crypto.
 * Requires a test runtime with Web Crypto support.
 */
const platformCrypto = globalThis.crypto;

const platformDigest: ExportNameDependencies = {
  sha256: async (bytes) => {
    if (!platformCrypto?.subtle) {
      throw new Error("Test runtime requires Web Crypto");
    }

    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);

    return new Uint8Array(
      await platformCrypto.subtle.digest("SHA-256", buffer),
    );
  },
};

function ready(report: ExportNamesReport) {
  if (report.status !== "ready") {
    throw new Error(`Expected ready names: ${JSON.stringify(report.errors)}`);
  }

  return report.names;
}

async function expectedSuffix(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));

  const digest = await platformDigest.sha256(bytes);

  return Array.from(digest.subarray(0, 6))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function codes(report: ExportNamesReport): string[] {
  return report.errors.map((error) => error.code);
}

describe("palette export names", () => {
  it("returns an empty mapping without requiring a digest", async () => {
    const sha256 = vi.fn(platformDigest.sha256);

    expect(await createPaletteExportNames([], { sha256 })).toEqual({
      status: "ready",
      namingVersion: "path-v1",
      names: [],
      errors: [],
    });

    expect(sha256).not.toHaveBeenCalled();
  });

  it("uses the complete-palette ordinal without renumbering", async () => {
    const names = ready(
      await createPaletteExportNames([
        {
          colorId: "seventh",
          ordinal: 7,
        },
        {
          colorId: "last",
          ordinal: 6000,
        },
      ]),
    );

    expect(names.map((name) => name.base)).toEqual([
      "tcl-n-0007",
      "tcl-n-6000",
    ]);
  });

  it("builds all six property names", async () => {
    const [name] = ready(
      await createPaletteExportNames([
        {
          colorId: "one",
          ordinal: 1,
        },
      ]),
    );

    expect(name.properties).toEqual({
      background: "--tcl-n-0001-background",
      text: "--tcl-n-0001-text",

      backgroundHover: "--tcl-n-0001-background-hover",
      textHover: "--tcl-n-0001-text-hover",

      backgroundActive: "--tcl-n-0001-background-active",
      textActive: "--tcl-n-0001-text-active",
    });
  });

  it("hashes the versioned JSON path with UTF-8", async () => {
    const path = ["Brand", "цвет", "accent"];

    const captured: string[] = [];

    const [name] = ready(
      await createPaletteExportNames(
        [
          {
            colorId: "one",
            ordinal: 1,
            path,
          },
        ],
        {
          sha256: async (bytes) => {
            captured.push(new TextDecoder().decode(bytes));
            return platformDigest.sha256(bytes);
          },
        },
      ),
    );

    expect(captured).toEqual([JSON.stringify(["path-v1", path])]);

    expect(name.base).toBe(
      `tcl-p-brand-accent-${await expectedSuffix(["path-v1", path])}`,
    );

    expect(name.path).toEqual(path);
    expect(name.path).not.toBe(path);
  });

  it("uses a key before a path and retains provenance", async () => {
    const [name] = ready(
      await createPaletteExportNames(
        [
          {
            colorId: "one",
            ordinal: 1,
            path: ["original", "token"],
            exportKey: "My.Accent",
          },
        ],
        platformDigest,
      ),
    );

    expect(name.basis).toBe("key");
    expect(name.exportKey).toBe("My.Accent");
    expect(name.path).toEqual(["original", "token"]);

    expect(name.base).toBe(
      `tcl-k-my-accent-${await expectedSuffix(["key-v1", "My.Accent"])}`,
    );
  });

  it("preserves path segment boundaries in the digest", async () => {
    const names = ready(
      await createPaletteExportNames(
        [
          {
            colorId: "flat",
            ordinal: 1,
            path: ["brand-accent"],
          },
          {
            colorId: "nested",
            ordinal: 2,
            path: ["brand", "accent"],
          },
        ],
        platformDigest,
      ),
    );

    expect(names[0].base).toMatch(/^tcl-p-brand-accent-/);
    expect(names[1].base).toMatch(/^tcl-p-brand-accent-/);

    expect(names[0].base).not.toBe(names[1].base);
  });

  it("distinguishes an empty path from an empty segment and no path", async () => {
    const names = ready(
      await createPaletteExportNames(
        [
          {
            colorId: "empty-path",
            ordinal: 1,
            path: [],
          },
          {
            colorId: "empty-segment",
            ordinal: 2,
            path: [""],
          },
          {
            colorId: "manual",
            ordinal: 3,
          },
        ],
        platformDigest,
      ),
    );

    expect(names[0].basis).toBe("path");
    expect(names[1].basis).toBe("path");
    expect(names[2].basis).toBe("ordinal");

    expect(new Set(names.map((name) => name.base)).size).toBe(3);
  });

  it("does not normalize Unicode paths", async () => {
    const names = ready(
      await createPaletteExportNames(
        [
          {
            colorId: "composed",
            ordinal: 1,
            path: ["é"],
          },
          {
            colorId: "decomposed",
            ordinal: 2,
            path: ["e\u0301"],
          },
        ],
        platformDigest,
      ),
    );

    expect(names[0].path).toEqual(["é"]);
    expect(names[1].path).toEqual(["e\u0301"]);

    expect(names[0].base).not.toBe(names[1].base);
  });

  it("preserves lone surrogates through canonical JSON escaping", async () => {
    const path = ["\ud800"];

    let canonical = "";

    const [name] = ready(
      await createPaletteExportNames(
        [
          {
            colorId: "one",
            ordinal: 1,
            path,
          },
        ],
        {
          sha256: async (bytes) => {
            canonical = new TextDecoder().decode(bytes);
            return platformDigest.sha256(bytes);
          },
        },
      ),
    );

    expect(canonical).toBe(JSON.stringify(["path-v1", path]));

    expect(canonical).toContain("\\ud800");
    expect(name.path).toEqual(path);
  });

  it("uses a bounded ASCII readable part without transliteration", async () => {
    const names = ready(
      await createPaletteExportNames(
        [
          {
            colorId: "unicode",
            ordinal: 1,
            path: ["Цвет", "Основной"],
          },
          {
            colorId: "long",
            ordinal: 2,
            path: ["A".repeat(80)],
          },
        ],
        platformDigest,
      ),
    );

    expect(names[0].base).toMatch(/^tcl-p-token-[a-f0-9]{12}$/);

    expect(names[1].base).toMatch(
      new RegExp(`^tcl-p-${"a".repeat(48)}-[a-f0-9]{12}$`),
    );
  });

  it("keeps path-based names stable across reordering and local id changes", async () => {
    const first = ready(
      await createPaletteExportNames(
        [
          {
            colorId: "old-a",
            ordinal: 1,
            path: ["brand", "accent"],
          },
          {
            colorId: "old-b",
            ordinal: 2,
            path: ["brand", "surface"],
          },
        ],
        platformDigest,
      ),
    );

    const second = ready(
      await createPaletteExportNames(
        [
          {
            colorId: "new-b",
            ordinal: 8,
            path: ["brand", "surface"],
          },
          {
            colorId: "new-a",
            ordinal: 12,
            path: ["brand", "accent"],
          },
        ],
        platformDigest,
      ),
    );

    expect(first[0].base).toBe(second[1].base);
    expect(first[1].base).toBe(second[0].base);
  });

  it("keeps key-based names stable across path and ordinal changes", async () => {
    const first = ready(
      await createPaletteExportNames(
        [
          {
            colorId: "old",
            ordinal: 1,
            path: ["old", "path"],
            exportKey: "project.accent",
          },
        ],
        platformDigest,
      ),
    );

    const second = ready(
      await createPaletteExportNames(
        [
          {
            colorId: "new",
            ordinal: 17,
            path: ["new", "path"],
            exportKey: "project.accent",
          },
        ],
        platformDigest,
      ),
    );

    expect(first[0].base).toBe(second[0].base);
  });

  it("treats explicit keys as case-sensitive identities", async () => {
    const names = ready(
      await createPaletteExportNames(
        [
          {
            colorId: "upper",
            ordinal: 1,
            exportKey: "Accent",
          },
          {
            colorId: "lower",
            ordinal: 2,
            exportKey: "accent",
          },
        ],
        platformDigest,
      ),
    );

    expect(names[0].base).not.toBe(names[1].base);
  });

  it.each([
    "",
    " leading",
    "trailing ",
    "-accent",
    ".accent",
    "_accent",
    "цвет",
    "a/b",
    "a:b",
    "a".repeat(129),
  ])("rejects invalid explicit key %j without fallback", async (exportKey) => {
    const report = await createPaletteExportNames(
      [
        {
          colorId: "one",
          ordinal: 1,
          path: ["otherwise", "valid"],
          exportKey,
        },
      ],
      platformDigest,
    );

    expect(report.status).toBe("error");
    expect(report.names).toEqual([]);
    expect(codes(report)).toContain("invalid-export-key");
  });

  it("accepts the maximum explicit-key length", async () => {
    const names = ready(
      await createPaletteExportNames(
        [
          {
            colorId: "one",
            ordinal: 1,
            exportKey: "a".repeat(128),
          },
        ],
        platformDigest,
      ),
    );

    expect(names).toHaveLength(1);
  });

  it("reports repeated paths instead of merging rows", async () => {
    const report = await createPaletteExportNames(
      [
        {
          colorId: "first",
          ordinal: 1,
          path: ["brand", "accent"],
        },
        {
          colorId: "second",
          ordinal: 2,
          path: ["brand", "accent"],
        },
      ],
      platformDigest,
    );

    expect(report).toEqual({
      status: "error",
      namingVersion: "path-v1",
      names: [],

      errors: [
        {
          code: "duplicate-path",
          colorIds: ["first", "second"],
        },
      ],
    });
  });

  it("allows overriding one of two repeated paths with a key", async () => {
    const names = ready(
      await createPaletteExportNames(
        [
          {
            colorId: "first",
            ordinal: 1,
            path: ["brand", "accent"],
          },
          {
            colorId: "second",
            ordinal: 2,
            path: ["brand", "accent"],
            exportKey: "brand.accent.alternative",
          },
        ],
        platformDigest,
      ),
    );

    expect(names.map((name) => name.basis)).toEqual(["path", "key"]);

    expect(names[0].path).toEqual(names[1].path);
    expect(names[0].base).not.toBe(names[1].base);
  });

  it("rejects duplicate explicit keys", async () => {
    const report = await createPaletteExportNames(
      [
        {
          colorId: "first",
          ordinal: 1,
          exportKey: "accent",
        },
        {
          colorId: "second",
          ordinal: 2,
          exportKey: "accent",
        },
      ],
      platformDigest,
    );

    expect(codes(report)).toContain("duplicate-export-key");
    expect(report.names).toEqual([]);
  });

  it("rejects duplicate local ids and full-palette ordinals", async () => {
    const report = await createPaletteExportNames([
      {
        colorId: "same",
        ordinal: 1,
      },
      {
        colorId: "same",
        ordinal: 1,
      },
    ]);

    expect(codes(report)).toContain("duplicate-color-id");
    expect(codes(report)).toContain("duplicate-ordinal");
    expect(report.names).toEqual([]);
  });

  it.each([0, -1, 1.5, 6001, Number.NaN])(
    "rejects invalid ordinal %s",
    async (ordinal) => {
      const report = await createPaletteExportNames([
        {
          colorId: "one",
          ordinal,
        },
      ]);

      expect(codes(report)).toContain("invalid-entry");
      expect(report.names).toEqual([]);
    },
  );

  it("rejects invalid path values and sparse arrays at runtime", async () => {
    const invalidPaths: unknown[] = [
      null,
      "brand.accent",
      {},
      [42],
      ["brand", null],
      new Array(2),
    ];

    for (const path of invalidPaths) {
      const report = await createPaletteExportNames(
        [
          {
            colorId: "one",
            ordinal: 1,
            path: path as readonly string[],
          },
        ],
        platformDigest,
      );

      expect(codes(report)).toContain("invalid-entry");
      expect(report.names).toEqual([]);
    }
  });

  it("checks the entry limit before hashing", async () => {
    const sha256 = vi.fn(platformDigest.sha256);

    const input: ExportNameInput[] = Array.from(
      { length: 6001 },
      (_, index) => ({
        colorId: `color-${index}`,
        ordinal: index + 1,
        path: [String(index)],
      }),
    );

    const report = await createPaletteExportNames(input, { sha256 });

    expect(codes(report)).toEqual(["too-many-entries"]);
    expect(sha256).not.toHaveBeenCalled();
  });

  it("validates the complete input before hashing", async () => {
    const sha256 = vi.fn(platformDigest.sha256);

    const report = await createPaletteExportNames(
      [
        {
          colorId: "valid",
          ordinal: 1,
          path: ["brand", "accent"],
        },
        {
          colorId: "invalid",
          ordinal: 2,
          exportKey: " invalid",
        },
      ],
      { sha256 },
    );

    expect(report.status).toBe("error");
    expect(sha256).not.toHaveBeenCalled();
  });

  it("detects a forced final-name collision without partial output", async () => {
    const report = await createPaletteExportNames(
      [
        {
          colorId: "first",
          ordinal: 1,
          path: ["a.b"],
        },
        {
          colorId: "second",
          ordinal: 2,
          path: ["a_b"],
        },
      ],
      {
        sha256: async () => new Uint8Array(32),
      },
    );

    expect(report).toEqual({
      status: "error",
      namingVersion: "path-v1",
      names: [],

      errors: [
        {
          code: "name-collision",
          colorIds: ["first", "second"],
        },
      ],
    });
  });

  it("returns no partial mapping when a later digest fails", async () => {
    let calls = 0;

    const report = await createPaletteExportNames(
      [
        {
          colorId: "first",
          ordinal: 1,
          path: ["first"],
        },
        {
          colorId: "second",
          ordinal: 2,
          path: ["second"],
        },
      ],
      {
        sha256: async (bytes) => {
          calls += 1;

          if (calls === 2) {
            throw new Error("Digest failed");
          }

          return platformDigest.sha256(bytes);
        },
      },
    );

    expect(report).toEqual({
      status: "error",
      namingVersion: "path-v1",
      names: [],

      errors: [
        {
          code: "digest-failed",
          colorIds: ["second"],
        },
      ],
    });
  });

  it("rejects a dependency returning a non-SHA-256-sized result", async () => {
    const report = await createPaletteExportNames(
      [
        {
          colorId: "one",
          ordinal: 1,
          path: ["accent"],
        },
      ],
      {
        sha256: async () => new Uint8Array(16),
      },
    );

    expect(codes(report)).toEqual(["digest-failed"]);
    expect(report.names).toEqual([]);
  });

  it("copies all source data before the first asynchronous boundary", async () => {
    let release!: () => void;

    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const input = [
      {
        colorId: "first",
        ordinal: 1,
        path: ["brand", "first"],
      },
      {
        colorId: "second",
        ordinal: 2,
        path: ["brand", "second"],
      },
    ];

    const running = createPaletteExportNames(input, {
      sha256: async (bytes) => {
        await gate;
        return platformDigest.sha256(bytes);
      },
    });

    input[0].path[0] = "changed";
    input[1].path[0] = "changed";
    input[1].colorId = "changed-id";

    release();

    const names = ready(await running);

    expect(names[0].path).toEqual(["brand", "first"]);
    expect(names[1].path).toEqual(["brand", "second"]);
    expect(names[1].colorId).toBe("second");
  });

  it("does not mutate caller data", async () => {
    const input = [
      {
        colorId: "one",
        ordinal: 7,
        path: ["brand", "accent"],
        exportKey: "project.accent",
      },
    ];

    const before = structuredClone(input);

    await createPaletteExportNames(input, platformDigest);

    expect(input).toEqual(before);
  });

  it("uses platform SHA-256 when no dependency is supplied", async () => {
    if (!platformCrypto?.subtle) {
      throw new Error("Test runtime requires Web Crypto");
    }

    vi.stubGlobal("crypto", platformCrypto);

    try {
      const [name] = ready(
        await createPaletteExportNames([
          {
            colorId: "one",
            ordinal: 1,
            path: ["brand", "accent"],
          },
        ]),
      );

      expect(name.base).toBe(
        `tcl-p-brand-accent-${await expectedSuffix([
          "path-v1",
          ["brand", "accent"],
        ])}`,
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reports unavailable platform hashing without an alternate algorithm", async () => {
    vi.stubGlobal("crypto", undefined);

    try {
      const report = await createPaletteExportNames([
        {
          colorId: "one",
          ordinal: 1,
          path: ["accent"],
        },
      ]);

      expect(codes(report)).toEqual(["digest-unavailable"]);

      expect(report.names).toEqual([]);

      const ordinalNames = ready(
        await createPaletteExportNames([
          {
            colorId: "manual",
            ordinal: 7,
          },
        ]),
      );

      expect(ordinalNames[0].base).toBe("tcl-n-0007");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("export naming digest test helper", () => {
  it("matches the known SHA-256 digest of ASCII abc", async () => {
    const digest = await platformDigest.sha256(new TextEncoder().encode("abc"));

    const hex = Array.from(digest)
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");

    expect(hex).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
