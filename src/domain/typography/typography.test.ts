import { describe, expect, it } from "vitest";

import {
  assertTypography,
  copyTypography,
  defaultTypography,
} from "./typography";

describe("typography", () => {
  it("provides valid independent defaults", () => {
    const first = defaultTypography();
    const second = defaultTypography();

    expect(() => assertTypography(first)).not.toThrow();

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.font).not.toBe(second.font);
  });

  it("accepts a named family with a generic fallback", () => {
    expect(() =>
      assertTypography({
        ...defaultTypography(),
        font: {
          kind: "named",
          name: "Example Sans",
          fallback: "sans-serif",
        },
      }),
    ).not.toThrow();
  });

  it("does not treat a numeric weight as proof of font availability", () => {
    expect(() =>
      assertTypography({
        ...defaultTypography(),
        weight: 550,
      }),
    ).not.toThrow();
  });

  it("rejects an empty named family", () => {
    expect(() =>
      assertTypography({
        ...defaultTypography(),
        font: {
          kind: "named",
          name: " ",
          fallback: "sans-serif",
        },
      }),
    ).toThrow("invalid-font");
  });

  it("rejects control characters in a family name", () => {
    expect(() =>
      assertTypography({
        ...defaultTypography(),
        font: {
          kind: "named",
          name: "Example\nSans",
          fallback: "sans-serif",
        },
      }),
    ).toThrow("invalid-font");
  });

  it.each([
    { field: "size", value: Number.NaN, code: "invalid-size" },
    { field: "size", value: 9, code: "invalid-size" },
    { field: "weight", value: 901, code: "invalid-weight" },
    { field: "lineHeight", value: 0.5, code: "invalid-line-height" },
  ])("rejects invalid $field: $value", ({ field, value, code }) => {
    expect(() =>
      assertTypography({
        ...defaultTypography(),
        [field]: value,
      }),
    ).toThrow(code);
  });

  it("copies nested font settings", () => {
    const source = defaultTypography();
    const result = copyTypography(source);

    expect(result).toEqual(source);
    expect(result.font).not.toBe(source.font);
  });
});

describe("text alignment", () => {
  it("uses start by default", () => {
    expect(defaultTypography().alignment).toBe("start");
  });

  it.each(["start", "center", "end"] as const)(
    "accepts %s alignment",
    (alignment) => {
      const typography = {
        ...defaultTypography(),
        alignment,
      };

      expect(() => assertTypography(typography)).not.toThrow();

      expect(copyTypography(typography).alignment).toBe(alignment);
    },
  );

  it("rejects unsupported alignment", () => {
    expect(() =>
      assertTypography({
        ...defaultTypography(),
        alignment: "justify" as "start",
      }),
    ).toThrow("invalid-alignment");
  });
});

describe("portable local font description", () => {
  it("accepts local resource metadata", () => {
    expect(() =>
      assertTypography({
        ...defaultTypography(),

        font: {
          kind: "local",
          fallback: "sans-serif",

          description: {
            fileName: "Example.woff2",
            fileSize: 12345,
            style: "normal",
            weight: [100, 900],
          },
        },
      }),
    ).not.toThrow();
  });

  it("copies nested resource metadata", () => {
    const source = {
      ...defaultTypography(),

      font: {
        kind: "local" as const,
        fallback: "sans-serif" as const,

        description: {
          fileName: "Example.woff2",
          fileSize: 12345,
          style: "normal" as const,
          weight: [100, 900] as const,
        },
      },
    };

    const result = copyTypography(source);

    expect(result).toEqual(source);

    if (result.font.kind !== "local") {
      throw new Error("Expected a local font");
    }

    expect(result.font.description).not.toBe(source.font.description);

    expect(result.font.description.weight).not.toBe(
      source.font.description.weight,
    );
  });

  it("rejects a filesystem path instead of a filename", () => {
    expect(() =>
      assertTypography({
        ...defaultTypography(),

        font: {
          kind: "local",
          fallback: "sans-serif",

          description: {
            fileName: "private/fonts/Example.woff2",
            fileSize: 100,
            style: "normal",
            weight: 400,
          },
        },
      }),
    ).toThrow("invalid-font");
  });

  it("rejects a reversed variable weight range", () => {
    expect(() =>
      assertTypography({
        ...defaultTypography(),

        font: {
          kind: "local",
          fallback: "sans-serif",

          description: {
            fileName: "Example.woff2",
            fileSize: 100,
            style: "normal",
            weight: [900, 100],
          },
        },
      }),
    ).toThrow("invalid-font");
  });
});

describe("Google Fonts description", () => {
  it("accepts a normalized family and requested weight", () => {
    expect(() =>
      assertTypography({
        ...defaultTypography(),

        font: {
          kind: "google",
          fallback: "sans-serif",

          description: {
            family: "Open Sans",
            requestedWeight: 400,
          },
        },
      }),
    ).not.toThrow();
  });

  it("copies metadata independently", () => {
    const source = {
      ...defaultTypography(),

      font: {
        kind: "google" as const,
        fallback: "sans-serif" as const,

        description: {
          family: "Roboto",
          requestedWeight: 550,
        },
      },
    };

    const result = copyTypography(source);

    expect(result).toEqual(source);
    expect(result.font).not.toBe(source.font);

    if (result.font.kind !== "google") {
      throw new Error("Expected Google Fonts");
    }

    expect(result.font.description).not.toBe(source.font.description);
  });

  it("rejects an address instead of a family", () => {
    expect(() =>
      assertTypography({
        ...defaultTypography(),

        font: {
          kind: "google",
          fallback: "sans-serif",

          description: {
            family: "https://example.com/font",
            requestedWeight: 400,
          },
        },
      }),
    ).toThrow("invalid-font");
  });

  it("rejects a fractional provider request weight", () => {
    expect(() =>
      assertTypography({
        ...defaultTypography(),

        font: {
          kind: "google",
          fallback: "sans-serif",

          description: {
            family: "Roboto",
            requestedWeight: 400.5,
          },
        },
      }),
    ).toThrow("invalid-font");
  });
});
