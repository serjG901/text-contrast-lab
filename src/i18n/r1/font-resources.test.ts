import { describe, expect, it } from "vitest";

import type { FontResourceState } from "../../app/fonts/font-controller";

import type { FontChoice } from "../../domain/typography/typography";

import { fontResourceStatuses } from "./font-resources";

function state(changes: Partial<FontResourceState> = {}): FontResourceState {
  return {
    loading: null,
    error: null,
    cancelled: null,
    connected: null,
    ...changes,
  };
}

const google: FontChoice = {
  kind: "google",
  fallback: "sans-serif",

  description: {
    family: "Open Sans",
    requestedWeight: 400,
  },
};

const local: FontChoice = {
  kind: "local",
  fallback: "sans-serif",

  description: {
    fileName: "Example.woff2",
    fileSize: 100,
    style: "normal",
    weight: [300, 700],
  },
};

describe("font resource status tones", () => {
  it("shows loading only for the requested source", () => {
    const result = fontResourceStatuses(
      "ru",
      { kind: "generic", family: "system-ui" },
      state({ loading: "google" }),
      false,
      400,
    );

    expect(result.google.tone).toBe("loading");
    expect(result.local.tone).toBe("neutral");
  });

  it("shows a connected Google request as success", () => {
    const result = fontResourceStatuses(
      "en",
      google,
      state({ connected: google }),
      true,
      400,
    );

    expect(result.google.tone).toBe("success");
  });

  it("warns about a different sample weight", () => {
    const result = fontResourceStatuses(
      "ru",
      google,
      state({ connected: google }),
      true,
      700,
    );

    expect(result.google.tone).toBe("warning");
  });

  it("warns about a missing imported resource", () => {
    const result = fontResourceStatuses("ru", local, state(), false, 400);

    expect(result.local.tone).toBe("warning");
  });

  it("accepts a sample weight inside the supplied local range", () => {
    const result = fontResourceStatuses(
      "en",
      local,
      state({ connected: local }),
      true,
      550,
    );

    expect(result.local.tone).toBe("success");
  });

  it("warns outside the supplied local range", () => {
    const result = fontResourceStatuses(
      "en",
      local,
      state({ connected: local }),
      true,
      900,
    );

    expect(result.local.tone).toBe("warning");
  });

  it("reports a failed candidate as error while retaining the current source", () => {
    const result = fontResourceStatuses(
      "ru",
      local,

      state({
        connected: local,

        error: {
          source: "google",
          code: "stylesheet-failed",
        },
      }),

      true,
      400,
    );

    expect(result.google.tone).toBe("error");
    expect(result.local.tone).toBe("success");
  });

  it("shows cancellation neutrally", () => {
    const result = fontResourceStatuses(
      "en",
      google,
      state({ cancelled: "google" }),
      true,
      400,
    );

    expect(result.google.tone).toBe("neutral");
  });

  it("does not change tone with language", () => {
    const russian = fontResourceStatuses("ru", google, state(), false, 400);

    const english = fontResourceStatuses("en", google, state(), false, 400);

    expect(russian.google.tone).toBe(english.google.tone);
    expect(russian.google.message).not.toBe(english.google.message);
  });
});
