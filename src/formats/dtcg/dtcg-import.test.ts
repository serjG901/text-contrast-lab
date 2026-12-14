import { describe, expect, it } from "vitest";

import { createPalette } from "../../domain/palette/palette";
import { DEFAULT_DTCG_LIMITS, importDtcgColors } from "./dtcg-import";

function value(
  components: unknown = [0.123456789, 0.5, 1],
  extra: Record<string, unknown> = {},
) {
  return { colorSpace: "srgb", components, ...extra };
}

function token(colorValue: unknown = value(), type = "color") {
  return { $type: type, $value: colorValue };
}

function read(document: unknown) {
  return importDtcgColors(JSON.stringify(document));
}

function paths(report: ReturnType<typeof read>) {
  return report.colors.map((entry) => entry.path);
}

function chain(length: number, baseFirst = false): string {
  const entries: Record<string, unknown> = Object.create(null);

  if (baseFirst) entries.base = token();

  for (let index = 0; index < length; index += 1) {
    entries[`a${index}`] = {
      $value: index + 1 === length ? "{base}" : `{a${index + 1}}`,
    };
  }

  if (!baseFirst) entries.base = token();

  return JSON.stringify(entries);
}

describe("DTCG color subset", () => {
  it("imports sRGB without quantization and defaults alpha to 1", () => {
    const report = read({ ink: token() });

    expect(report.aborted).toBe(false);
    expect(report.errors).toEqual([]);
    expect(report.unsupported).toEqual([]);
    expect(report.colors[0].path).toEqual(["ink"]);
    expect(report.colors[0].input.color).toEqual({
      space: "srgb",
      channels: [0.123456789, 0.5, 1],
      alpha: 1,
    });
  });

  it("preserves transparent and fractional alpha", () => {
    const report = read({
      clear: token(value([1, 0, 0], { alpha: 0 })),
      translucent: token(value([0, 0, 0], { alpha: 0.125 })),
    });

    expect(report.colors.map((entry) => entry.input.color.alpha)).toEqual([
      0, 0.125,
    ]);
  });

  it("inherits the closest group type and allows a local override", () => {
    const report = read({
      $type: "number",
      palette: {
        $type: "color",
        nested: { ink: { $value: value() } },
        count: token(42, "number"),
      },
    });

    expect(paths(report)).toEqual([["palette", "nested", "ink"]]);
    expect(report.skippedNonColorTokens).toBe(1);
    expect(report.errors).toEqual([]);
  });

  it("uses the target type before a conflicting inherited alias type", () => {
    const report = read({
      base: token(),
      numbers: {
        $type: "number",
        alias: { $value: "{base}" },
      },
    });

    expect(paths(report)).toEqual([["base"], ["numbers", "alias"]]);
    expect(report.skippedNonColorTokens).toBe(0);
    expect(report.errors).toEqual([]);
  });

  it("does not turn a number alias into a color through group inheritance", () => {
    const report = read({
      count: token(3, "number"),
      palette: {
        $type: "color",
        alias: { $value: "{count}" },
      },
    });

    expect(report.colors).toEqual([]);
    expect(report.errors).toEqual([]);
    expect(report.skippedNonColorTokens).toBe(2);
  });

  it("rejects an explicitly incompatible alias type", () => {
    const report = read({
      count: token(3, "number"),
      wrong: { $type: "color", $value: "{count}" },
    });

    expect(report.errors).toEqual([
      { code: "reference-type-mismatch", path: ["wrong"] },
    ]);
  });

  it("resolves forward aliases and chains with independent output colors", () => {
    const report = read({
      a: { $value: "{b}" },
      b: { $value: "{base}" },
      base: token(),
    });

    expect(report.errors).toEqual([]);
    expect(report.colors).toHaveLength(3);

    for (const entry of report.colors) {
      expect(entry.input.color.channels).toEqual([0.123456789, 0.5, 1]);
    }

    expect(report.colors[0].input.color.channels).not.toBe(
      report.colors[1].input.color.channels,
    );
  });

  it("reports every cycle member and rejects dependants", () => {
    const report = read({
      dependent: { $value: "{a}" },
      a: { $value: "{b}" },
      b: { $value: "{a}" },
      self: { $value: "{self}" },
    });

    expect(report.colors).toEqual([]);
    expect(report.errors).toEqual(
      expect.arrayContaining([
        { code: "reference-target-invalid", path: ["dependent"] },
        { code: "reference-cycle", path: ["a"] },
        { code: "reference-cycle", path: ["b"] },
        { code: "reference-cycle", path: ["self"] },
      ]),
    );
  });

  it("distinguishes absent targets, group targets and property targets", () => {
    const report = read({
      group: {},
      base: token(),
      absent: { $value: "{missing}" },
      groupAlias: { $value: "{group}" },
      propertyAlias: { $value: "{base.components}" },
    });

    expect(report.errors).toEqual(
      expect.arrayContaining([
        { code: "reference-not-found", path: ["absent"] },
        { code: "invalid-reference-target", path: ["groupAlias"] },
        { code: "invalid-reference-target", path: ["propertyAlias"] },
      ]),
    );
  });

  it("supports an explicit $root reference but not a group alias", () => {
    const report = read({
      accent: {
        $type: "color",
        $root: { $value: value([1, 0, 0]) },
        light: { $value: value([1, 0.5, 0.5]) },
      },
      rootAlias: { $value: "{accent.$root}" },
      groupAlias: { $value: "{accent}" },
    });

    expect(paths(report)).toEqual([
      ["rootAlias"],
      ["accent", "light"],
      ["accent", "$root"],
    ]);
    expect(report.colors[0].input.color.channels).toEqual([1, 0, 0]);
    expect(report.errors).toEqual([
      { code: "invalid-reference-target", path: ["groupAlias"] },
    ]);
  });

  it("processes local tokens, root tokens, then nested groups", () => {
    const report = read({
      $type: "color",
      nested: { child: { $value: value() } },
      $root: { $value: value() },
      local: { $value: value() },
    });

    expect(paths(report)).toEqual([["local"], ["$root"], ["nested", "child"]]);
  });

  it("requires $root to be a token", () => {
    expect(read({ $root: {} }).errors).toEqual([
      { code: "invalid-root-token", path: ["$root"] },
    ]);
  });

  it("rejects mixed token/group structures", () => {
    const report = read({
      mixed: { ...token(), child: token() },
    });

    expect(report.colors).toEqual([]);
    expect(report.errors).toEqual([
      { code: "mixed-token-and-group", path: ["mixed"] },
    ]);
  });

  it("rejects forbidden name characters", () => {
    for (const name of ["a.b", "a{b", "a}b"]) {
      expect(read({ [name]: token() }).errors).toEqual([
        { code: "invalid-name", path: [name] },
      ]);
    }
  });

  it("accepts spaces, slashes, tildes, Unicode and empty names", () => {
    const report = read({
      " spaced ": token(),
      "my/group~name": token(),
      цвет: token(),
      "": token(),
      spacedAlias: { $value: "{ spaced }" },
      slashAlias: { $value: "{my/group~name}" },
      unicodeAlias: { $value: "{цвет}" },
      emptyAlias: { $value: "{}" },
    });

    expect(report.errors).toEqual([]);
    expect(report.unsupported).toEqual([]);
    expect(report.colors).toHaveLength(8);
  });

  it("preserves equal colors at different case-sensitive paths", () => {
    const report = read({
      Ink: token(),
      ink: token(),
      nested: { ink: token() },
    });

    expect(paths(report)).toEqual([["Ink"], ["ink"], ["nested", "ink"]]);
    expect(new Set(report.colors.map((entry) => entry.id)).size).toBe(3);
    expect(
      createPalette({
        kind: "custom",
        colors: report.colors,
      }),
    ).toHaveLength(3);
  });

  it.each(["$extends", "$ref"])(
    "blocks only the affected %s subtree and its aliases",
    (mechanism) => {
      const report = read({
        outer: {
          safe: token(),
          affected: {
            [mechanism]: mechanism === "$extends" ? "{base}" : "#/base",
            local: token(),
          },
        },
        base: { original: token() },
        alias: { $value: "{outer.affected.local}" },
        aliasChain: { $value: "{alias}" },
        unrelated: token(),
      });

      expect(paths(report)).toEqual([
        ["unrelated"],
        ["outer", "safe"],
        ["base", "original"],
      ]);
      expect(report.errors).toEqual([]);
      expect(report.unsupported).toEqual(
        expect.arrayContaining([
          {
            code:
              mechanism === "$extends"
                ? "unsupported-group-extension"
                : "unsupported-json-pointer",
            path: ["outer", "affected"],
          },
          { code: "unsupported-reference-target", path: ["alias"] },
          { code: "unsupported-reference-target", path: ["aliasChain"] },
        ]),
      );
    },
  );

  it("does not confuse a blocked prefix with a similarly named sibling", () => {
    const report = read({
      a: { $extends: "{base}" },
      ab: { ink: token() },
      alias: { $value: "{ab.ink}" },
    });

    expect(paths(report)).toEqual([["alias"], ["ab", "ink"]]);
    expect(report.errors).toEqual([]);
  });

  it("diagnoses a document-root extension instead of guessing its boundary", () => {
    const report = read({
      $extends: "{base}",
      local: token(),
    });

    expect(report.colors).toEqual([]);
    expect(report.unsupported).toEqual([
      { code: "unsupported-group-extension", path: [] },
    ]);
  });

  it("never resolves whole-value or component JSON Pointer by assumption", () => {
    const report = read({
      base: token(),
      pointerOnly: { $type: "color", $ref: "#/base/$value" },
      pointerAndValue: { ...token(), $ref: "#/base/$value" },
      component: token(value([{ $ref: "#/base/$value/components/0" }, 0, 0])),
      alias: { $value: "{pointerOnly}" },
    });

    expect(paths(report)).toEqual([["base"]]);
    expect(report.errors).toEqual([]);
    expect(report.unsupported).toEqual(
      expect.arrayContaining([
        { code: "unsupported-json-pointer", path: ["pointerOnly"] },
        { code: "unsupported-json-pointer", path: ["pointerAndValue"] },
        { code: "unsupported-json-pointer", path: ["component"] },
        { code: "unsupported-reference-target", path: ["alias"] },
      ]),
    );
  });

  it("does not accept curly component references", () => {
    expect(
      read({
        bad: token(value(["{base}", 0, 0])),
      }).errors,
    ).toEqual([{ code: "invalid-property-reference", path: ["bad"] }]);
  });

  it("does not substitute hex for an unsupported space or none", () => {
    const report = read({
      p3: token({
        colorSpace: "display-p3",
        components: [1, 0, 0],
        hex: "#ff0000",
      }),
      missing: token(value(["none", 0, 0], { hex: "#000000" })),
      alias: { $value: "{p3}" },
    });

    expect(report.colors).toEqual([]);
    expect(report.errors).toEqual([]);
    expect(report.unsupported).toEqual([
      { code: "unsupported-color-space", path: ["p3"] },
      { code: "unsupported-missing-component", path: ["missing"] },
      { code: "unsupported-reference-target", path: ["alias"] },
    ]);
  });

  it.each([
    [null, "invalid-color-value"],
    [{ components: [0, 0, 0] }, "missing-color-space"],
    [{ colorSpace: null, components: [0, 0, 0] }, "invalid-color-space"],
    [{ colorSpace: "custom", components: [0, 0, 0] }, "invalid-color-space"],
    [{ colorSpace: "srgb" }, "missing-components"],
    [value(null), "invalid-components"],
    [value([0, 0]), "invalid-components"],
    [value([0, 0, 0, 0]), "invalid-components"],
    [value(["0", 0, 0]), "invalid-component"],
    [value([-0.01, 0, 0]), "component-out-of-range"],
    [value([1.01, 0, 0]), "component-out-of-range"],
    [value([0, 0, 0], { alpha: null }), "invalid-alpha"],
    [value([0, 0, 0], { alpha: "none" }), "invalid-alpha"],
    [value([0, 0, 0], { alpha: 2 }), "invalid-alpha"],
    [value([0, 0, 0], { hex: "#000" }), "invalid-hex"],
    [value([0, 0, 0], { hex: "#00000000" }), "invalid-hex"],
    [value([0, 0, 0], { hex: "000000" }), "invalid-hex"],
  ])("rejects invalid color value %#", (colorValue, code) => {
    const report = read({ bad: token(colorValue) });

    expect(report.colors).toEqual([]);
    expect(report.errors).toEqual([{ code, path: ["bad"] }]);
  });

  it("rejects numeric overflow", () => {
    const report = importDtcgColors(
      '{"bad":{"$type":"color","$value":' +
        '{"colorSpace":"srgb","components":[1e999,0,0]}}}',
    );

    expect(report.errors).toEqual([
      { code: "invalid-component", path: ["bad"] },
    ]);
  });

  it("uses coordinates rather than a syntactically valid fallback", () => {
    const report = read({
      ink: token(value([0.1, 0.2, 0.3], { hex: "#FFFFFF" })),
    });

    expect(report.errors).toEqual([]);
    expect(report.colors[0].input.color.channels).toEqual([0.1, 0.2, 0.3]);
  });

  it("does not traverse metadata or extensions as semantic references", () => {
    const report = read({
      $description: "Group",
      $deprecated: "Use another group",
      $extensions: {
        "org.example": { $ref: "vendor data", nested: token() },
      },
      ink: {
        ...token(),
        $deprecated: false,
        $extensions: { "org.example": { $extends: "vendor data" } },
      },
    });

    expect(report.errors).toEqual([]);
    expect(report.unsupported).toEqual([]);
    expect(paths(report)).toEqual([["ink"]]);
    expect(report).not.toHaveProperty("sourceText");
  });

  it.each([
    ["$description", 42, "invalid-description"],
    ["$extensions", [], "invalid-extensions"],
    ["$deprecated", {}, "invalid-deprecated"],
  ])("validates metadata %s", (key, entry, code) => {
    const report = read({ ink: { ...token(), [key]: entry } });

    expect(report.errors).toEqual([{ code, path: ["ink"] }]);
    expect(report.unsupported).toEqual([]);
  });

  it("rejects unknown types and does not infer a missing literal type", () => {
    const report = read({
      unknown: token("x", "string"),
      untyped: { $value: value() },
    });

    expect(report.errors).toEqual(
      expect.arrayContaining([
        { code: "invalid-type", path: ["unknown"] },
        { code: "missing-token-type", path: ["untyped"] },
      ]),
    );
    expect(report.skippedNonColorTokens).toBe(0);
  });

  it("accepts empty groups", () => {
    expect(read({ empty: {} }).errors).toEqual([]);
  });

  it("accepts prototype-like names as own JSON keys", () => {
    const report = importDtcgColors(
      '{"__proto__":{"$type":"color","$value":' +
        '{"colorSpace":"srgb","components":[0,0,0]}},' +
        '"constructor":{"$value":"{__proto__}"},' +
        '"toString":{"$value":"{constructor}"}}',
    );

    expect(report.errors).toEqual([]);
    expect(paths(report)).toEqual([
      ["__proto__"],
      ["constructor"],
      ["toString"],
    ]);
    expect(Object.prototype).not.toHaveProperty("colorSpace");
  });

  it("does not resolve absent targets through Object.prototype", () => {
    const report = read({
      a: { $value: "{__proto__}" },
      b: { $value: "{constructor}" },
      c: { $value: "{toString}" },
    });

    expect(report.colors).toEqual([]);
    expect(report.errors).toEqual([
      { code: "reference-not-found", path: ["a"] },
      { code: "reference-not-found", path: ["b"] },
      { code: "reference-not-found", path: ["c"] },
    ]);
  });

  it("checks size and depth before JSON.parse", () => {
    expect(
      importDtcgColors("{not JSON", {
        maxInputCodeUnits: 2,
      }).errors[0].code,
    ).toBe("input-size-limit");

    expect(
      importDtcgColors("[".repeat(100), {
        maxDepth: 4,
      }).errors[0].code,
    ).toBe("depth-limit");
  });

  it("does not count braces in strings as nesting", () => {
    const report = importDtcgColors(
      JSON.stringify({ $description: '"\\' + "{[".repeat(100) }),
      { maxDepth: 1 },
    );

    expect(report.errors).toEqual([]);
  });

  it("counts metadata towards the node limit", () => {
    const report = importDtcgColors(
      JSON.stringify({ $extensions: { "org.example": [1, 2, 3] } }),
      { maxNodes: 3 },
    );

    expect(report.errors[0].code).toBe("node-limit");
    expect(report.aborted).toBe(true);
  });

  it("fails closed when the accepted-color limit is exceeded", () => {
    const report = importDtcgColors(
      JSON.stringify({ a: token(), b: token() }),
      { maxColors: 1 },
    );

    expect(report.colors).toEqual([]);
    expect(report.aborted).toBe(true);
    expect(report.errors[0].code).toBe("color-limit");
  });

  it("resolves a long chain within the configured bounds", () => {
    const report = importDtcgColors(chain(100), {
      maxReferenceDepth: 100,
      maxReferenceSteps: 100,
    });

    expect(report.aborted).toBe(false);
    expect(report.errors).toEqual([]);
    expect(report.colors).toHaveLength(101);
  });

  it("bounds total reference work on a long chain", () => {
    const report = importDtcgColors(chain(100), {
      maxReferenceDepth: 100,
      maxReferenceSteps: 50,
    });

    expect(report.colors).toEqual([]);
    expect(report.aborted).toBe(true);
    expect(report.errors[0].code).toBe("reference-step-limit");
  });

  it("bounds a long chain's depth", () => {
    const report = importDtcgColors(chain(100), {
      maxReferenceDepth: 50,
    });

    expect(report.colors).toEqual([]);
    expect(report.errors[0].code).toBe("reference-depth-limit");
  });

  it("counts cached suffixes towards alias depth", () => {
    const report = read({
      base: token(),
      b: { $value: "{base}" },
      a: { $value: "{b}" },
    });

    expect(report.colors).toHaveLength(3);

    const limited = importDtcgColors(
      JSON.stringify({
        base: token(),
        b: { $value: "{base}" },
        a: { $value: "{b}" },
      }),
      { maxReferenceDepth: 1 },
    );

    expect(limited.colors).toEqual([]);
    expect(limited.errors[0].code).toBe("reference-depth-limit");
  });

  it("bounds work across many independent aliases", () => {
    const document: Record<string, unknown> = Object.create(null);
    document.base = token();

    for (let index = 0; index < 100; index += 1) {
      document[`alias${index}`] = { $value: "{base}" };
    }

    const report = importDtcgColors(JSON.stringify(document), {
      maxReferenceSteps: 50,
    });

    expect(report.colors).toEqual([]);
    expect(report.errors[0].code).toBe("reference-step-limit");
  });

  it("rejects invalid or raised product limits", () => {
    expect(importDtcgColors("{}", { maxNodes: 0 }).errors[0].code).toBe(
      "invalid-limits",
    );

    expect(
      importDtcgColors("{}", {
        maxColors: DEFAULT_DTCG_LIMITS.maxColors + 1,
      }).errors[0].code,
    ).toBe("invalid-limits");
  });

  it("rejects malformed JSON and invalid document roots", () => {
    expect(importDtcgColors("{").errors[0].code).toBe("invalid-json");
    expect(importDtcgColors("[]").errors[0].code).toBe("invalid-document-root");
    expect(read(token()).errors[0].code).toBe("invalid-document-root");
  });

  it("does not mutate caller data and returns independent numerical data", () => {
    const channels = Object.freeze([0.123456789, 0.5, 1]);
    const source = Object.freeze({
      ink: Object.freeze({
        $type: "color",
        $value: Object.freeze({
          colorSpace: "srgb",
          components: channels,
        }),
      }),
    });

    const text = JSON.stringify(source);
    const before = JSON.stringify(source);
    const first = importDtcgColors(text);
    const second = importDtcgColors(text);

    expect(JSON.stringify(source)).toBe(before);
    expect(text).toBe(before);
    expect(first).toEqual(second);
    expect(first.colors[0].path).not.toBe(second.colors[0].path);
    expect(first.colors[0].input.color.channels).not.toBe(
      second.colors[0].input.color.channels,
    );
  });
});
