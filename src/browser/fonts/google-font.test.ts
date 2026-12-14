import { describe, expect, it } from "vitest";

import { googleFontStylesheetURL, normalizeGoogleFamily } from "./google-font";

describe("Google Fonts request", () => {
  it("normalizes whitespace in a family name", () => {
    expect(normalizeGoogleFamily("  Open   Sans  ")).toBe("Open Sans");
  });

  it("uses the fixed HTTPS endpoint", () => {
    const result = new URL(
      googleFontStylesheetURL({
        family: "Open Sans",
        weight: 400,
      }),
    );

    expect(result.origin).toBe("https://fonts.googleapis.com");

    expect(result.pathname).toBe("/css2");

    expect(result.searchParams.get("family")).toBe("Open Sans:wght@400");

    expect(result.searchParams.get("display")).toBe("swap");
  });

  it("supports an explicit integer weight", () => {
    const result = new URL(
      googleFontStylesheetURL({
        family: "Roboto",
        weight: 550,
      }),
    );

    expect(result.searchParams.get("family")).toBe("Roboto:wght@550");
  });

  it.each([
    "",
    "   ",
    "https://example.com/font",
    "Example; color: red",
    'Example"Family',
    "Example\n<script>",
  ])("rejects invalid family input: %j", (family) => {
    expect(() =>
      googleFontStylesheetURL({
        family,
        weight: 400,
      }),
    ).toThrow("invalid-family");
  });

  it.each([99, 901, 400.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid request weight: %s",
    (weight) => {
      expect(() =>
        googleFontStylesheetURL({
          family: "Roboto",
          weight,
        }),
      ).toThrow("invalid-weight");
    },
  );

  it("does not add arbitrary query parameters from the name", () => {
    expect(() =>
      googleFontStylesheetURL({
        family: "Roboto&display=block",
        weight: 400,
      }),
    ).toThrow("invalid-family");
  });
});
