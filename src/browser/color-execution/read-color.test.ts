import { describe, expect, it } from "vitest";

import { opaque } from "../../domain/colors/srgb";

import { branchFromColor, parseComputedSRGB } from "./read-color";

describe("computed sRGB reader", () => {
  it("reads a custom opaque paint", () => {
    const result = parseComputedSRGB("color(srgb 0.94 0.92 0.9 / 1)");

    expect(result).toMatchObject({
      status: "ok",
      color: {
        channels: [0.94, 0.92, 0.9],
        alpha: 1,
      },
    });
  });

  it("reads legacy RGB", () => {
    expect(parseComputedSRGB("rgb(18, 52, 86)")).toMatchObject({
      status: "ok",
      color: {
        channels: [18 / 255, 52 / 255, 86 / 255],
      },
    });
  });

  it("reads percentages", () => {
    expect(parseComputedSRGB("rgb(100% 50% 0% / 100%)")).toMatchObject({
      status: "ok",
      color: {
        channels: [1, 0.5, 0],
      },
    });
  });

  it("reads scientific notation", () => {
    expect(parseComputedSRGB("color(srgb 1e-3 0 0)")).toMatchObject({
      status: "ok",
      color: {
        channels: [0.001, 0, 0],
      },
    });
  });

  it("does not accept transparent text in this reader", () => {
    expect(parseComputedSRGB("rgb(255 255 255 / 0.5)").status).toBe(
      "outside-domain",
    );
  });

  it("does not silently clip extended coordinates", () => {
    expect(parseComputedSRGB("color(srgb 1.1 0 0)").status).toBe(
      "outside-domain",
    );
  });

  it.each([
    "",
    "red",
    "color(display-p3 1 0 0)",
    "rgb(0junk 0 0)",
    "color(srgb 0 0)",
    "color(srgb 0 0 0 / 1 / 1)",
  ])("keeps unsupported serialization explicit: %s", (input) => {
    expect(parseComputedSRGB(input).status).toBe("unparsed");
  });
});

describe("diagnostic branch classification", () => {
  it("classifies exact extremes", () => {
    expect(branchFromColor(opaque([1, 1, 1]))).toBe("light");
    expect(branchFromColor(opaque([0, 0, 0]))).toBe("dark");
  });

  it("does not classify a custom paint as an extreme", () => {
    expect(branchFromColor(opaque([0.999, 0.999, 0.999]))).toBeNull();
  });
});
