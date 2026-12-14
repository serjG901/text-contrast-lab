import { describe, expect, it } from "vitest";

import { importDtcgColors } from "./dtcg-import";

import type { ImportReport } from "./dtcg-import";

import {
  createDtcgImportRequest,
  dtcgImportAvailability,
} from "./import-policy";

function cleanReport(): ImportReport {
  return importDtcgColors(
    JSON.stringify({
      ink: {
        $type: "color",
        $value: {
          colorSpace: "srgb",
          components: [0.123456789, 0.5, 1],
          alpha: 0.37,
        },
      },
    }),
  );
}

function partialReport(): ImportReport {
  const clean = cleanReport();

  return {
    ...clean,

    unsupported: [
      {
        code: "unsupported-color-space",
        path: ["brand", "wide-gamut"],
      },
    ],
  };
}

describe("DTCG import confirmation policy", () => {
  it("does not allow an action before a report exists", () => {
    expect(dtcgImportAvailability(null, false)).toEqual({
      partial: false,
      allowed: false,
      reason: "no-report",
    });

    expect(createDtcgImportRequest(null, "add", true)).toBeNull();
  });

  it("allows a complete color subset without partial confirmation", () => {
    expect(dtcgImportAvailability(cleanReport(), false)).toEqual({
      partial: false,
      allowed: true,
      reason: null,
    });
  });

  it("does not treat skipped non-color tokens as partial failure", () => {
    const report = importDtcgColors(
      JSON.stringify({
        ink: {
          $type: "color",
          $value: {
            colorSpace: "srgb",
            components: [0, 0, 0],
          },
        },

        count: {
          $type: "number",
          $value: 42,
        },
      }),
    );

    expect(report.skippedNonColorTokens).toBe(1);

    expect(dtcgImportAvailability(report, false)).toEqual({
      partial: false,
      allowed: true,
      reason: null,
    });
  });

  it.each(["errors", "unsupported"] as const)(
    "requires explicit confirmation when %s are present",
    (field) => {
      const report: ImportReport = {
        ...cleanReport(),

        [field]: [
          {
            code:
              field === "errors"
                ? "reference-not-found"
                : "unsupported-color-space",
            path: ["unavailable"],
          },
        ],
      };

      expect(dtcgImportAvailability(report, false)).toEqual({
        partial: true,
        allowed: false,
        reason: "partial-confirmation-required",
      });

      expect(createDtcgImportRequest(report, "add", false)).toBeNull();

      expect(dtcgImportAvailability(report, true)).toEqual({
        partial: true,
        allowed: true,
        reason: null,
      });
    },
  );

  it("never allows an aborted report", () => {
    const report: ImportReport = {
      ...cleanReport(),
      aborted: true,
    };

    for (const confirmed of [false, true]) {
      expect(dtcgImportAvailability(report, confirmed)).toEqual({
        partial: false,
        allowed: false,
        reason: "aborted",
      });

      expect(createDtcgImportRequest(report, "replace", confirmed)).toBeNull();
    }
  });

  it("does not interpret an empty result as a clear command", () => {
    const report: ImportReport = {
      colors: [],
      errors: [],
      unsupported: [],
      skippedNonColorTokens: 1,
      aborted: false,
    };

    expect(dtcgImportAvailability(report, true)).toEqual({
      partial: false,
      allowed: false,
      reason: "no-colors",
    });

    expect(createDtcgImportRequest(report, "replace", true)).toBeNull();
  });

  it("cannot authorize an empty partial result", () => {
    const report: ImportReport = {
      ...partialReport(),
      colors: [],
    };

    expect(dtcgImportAvailability(report, true)).toEqual({
      partial: true,
      allowed: false,
      reason: "no-colors",
    });
  });

  it.each(["add", "replace"] as const)(
    "builds an explicit %s request from the complete accepted subset",
    (action) => {
      const report = cleanReport();

      const request = createDtcgImportRequest(report, action, false);

      expect(request).toEqual({
        action,
        colors: report.colors,
        partial: false,
      });

      expect(request?.colors).toBe(report.colors);
    },
  );

  it("marks an explicitly confirmed partial request", () => {
    const report = partialReport();

    expect(createDtcgImportRequest(report, "add", true)).toEqual({
      action: "add",
      colors: report.colors,
      partial: true,
    });
  });

  it("does not mark a clean report as partial because a checkbox was true", () => {
    const report = cleanReport();

    expect(createDtcgImportRequest(report, "replace", true)?.partial).toBe(
      false,
    );
  });

  it("does not mutate the report or quantize its colors", () => {
    const report = partialReport();
    const before = structuredClone(report);

    dtcgImportAvailability(report, false);
    createDtcgImportRequest(report, "add", true);
    createDtcgImportRequest(report, "replace", true);

    expect(report).toEqual(before);

    expect(report.colors[0].input.color.channels).toEqual([
      0.123456789, 0.5, 1,
    ]);

    expect(report.colors[0].input.color.alpha).toBe(0.37);
  });
});
