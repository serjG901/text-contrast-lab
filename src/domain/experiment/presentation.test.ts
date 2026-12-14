import { describe, expect, it } from "vitest";

import {
  assertGeometry,
  copyGeometry,
  defaultGeometry,
  sampleText,
} from "./presentation";

describe("sample presentation", () => {
  it("uses separate long and short content", () => {
    const content = {
      label: "Groceries",
      text: "A longer text sample.",
    };

    expect(sampleText("block", content)).toBe(content.text);
    expect(sampleText("tag", content)).toBe(content.label);
    expect(sampleText("button", content)).toBe(content.label);
  });

  it("does not silently truncate content", () => {
    const label = "x".repeat(40);

    expect(
      sampleText("tag", {
        label,
        text: "",
      }),
    ).toBe(label);
  });

  it("provides valid defaults for every kind", () => {
    for (const kind of ["block", "tag", "button"] as const) {
      expect(() => assertGeometry(defaultGeometry(kind))).not.toThrow();
    }
  });

  it("uses content width for tags and buttons", () => {
    expect(defaultGeometry("tag").width).toBe("content");
    expect(defaultGeometry("button").width).toBe("content");
    expect(defaultGeometry("block").width).toBe("fill");
  });

  it("supports independent padding sides", () => {
    const geometry = {
      ...defaultGeometry("button"),
      padding: {
        top: 4,
        right: 8,
        bottom: 12,
        left: 16,
      },
    };

    expect(() => assertGeometry(geometry)).not.toThrow();
  });

  it("rejects invalid padding", () => {
    const initial = defaultGeometry("tag");

    expect(() =>
      assertGeometry({
        ...initial,
        padding: {
          ...initial.padding,
          left: -1,
        },
      }),
    ).toThrow("invalid-padding");
  });

  it("rejects negative blur", () => {
    const initial = defaultGeometry("button");

    expect(() =>
      assertGeometry({
        ...initial,
        shadow: {
          ...initial.shadow,
          blur: -1,
        },
      }),
    ).toThrow("invalid-shadow");
  });

  it("copies geometry without shared nested data", () => {
    const source = defaultGeometry("button");
    const result = copyGeometry(source);

    expect(result).toEqual(source);

    expect(result.padding).not.toBe(source.padding);
    expect(result.shadow).not.toBe(source.shadow);

    expect(result.shadow.color).not.toBe(source.shadow.color);

    expect(result.shadow.color.channels).not.toBe(source.shadow.color.channels);
  });
});
