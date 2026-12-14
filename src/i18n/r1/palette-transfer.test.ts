import { describe, expect, it } from "vitest";

import { paletteTransferLabels } from "./palette-transfer";

describe("palette transfer labels", () => {
  it("provides matching non-empty messages", () => {
    const ru = paletteTransferLabels("ru");
    const en = paletteTransferLabels("en");

    expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort());

    for (const labels of [ru, en]) {
      for (const message of Object.values(labels)) {
        expect(message.trim().length).toBeGreaterThan(0);
      }
    }
  });
});
