import { describe, expect, it } from "vitest";

import {
  defaultBackground,
  defaultStateSettings,
  defaultTextPolicy,
} from "./defaults";

describe("scene defaults", () => {
  it("provides the original opaque background", () => {
    const background = defaultBackground();

    expect(background.color.channels).toEqual([32 / 255, 128 / 255, 223 / 255]);

    expect(background.color.alpha).toBe(1);
  });

  it("returns independent default objects", () => {
    const first = defaultBackground();
    const second = defaultBackground();

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.color.channels).not.toBe(second.color.channels);

    const firstStates = defaultStateSettings();
    const secondStates = defaultStateSettings();

    expect(firstStates).toEqual(secondStates);
    expect(firstStates.hover).not.toBe(secondStates.hover);
  });

  it("provides the initial state policy", () => {
    expect(defaultTextPolicy()).toBe("preserve-default");
  });

  it("provides independent default-relative state changes", () => {
    expect(defaultStateSettings()).toEqual({
      hover: {
        kind: "shade",
        amount: -0.1,
      },

      active: {
        kind: "shade",
        amount: -0.2,
      },
    });
  });
});
