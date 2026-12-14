import { describe, expect, it } from "vitest";

import { exportReportTone } from "./report-tone";

import type {
  ExportStateCheck,
  ExportVerificationReport,
} from "./verify-export";

function check(
  state: ExportStateCheck["state"],
  status: ExportStateCheck["status"] = "matches",
): ExportStateCheck {
  return {
    state,
    status,

    expectedBackground: "color(srgb 1 1 1)",
    actualBackgrounds: ["color(srgb 1 1 1)"],

    expectedForeground: "color(srgb 0 0 0)",
    actualForegrounds: ["color(srgb 0 0 0)"],

    backgroundMatches: status === "matches",
    foregroundMatches: status === "matches",

    foregroundMaxChannelDifference: status === "matches" ? 0 : null,
  };
}

function report(checks: readonly ExportStateCheck[]): ExportVerificationReport {
  return {
    version: 1,
    format: "css-color-class",
    source: "current",
    generatorVersion: 1,

    environment: {
      userAgent: "test",
    },

    status: "completed",
    checks,
  };
}

describe("export verification tone", () => {
  it("reports success when all three states match", () => {
    expect(
      exportReportTone(
        report([check("default"), check("hover"), check("active")]),
      ),
    ).toBe("success");
  });

  it("warns when a state differs", () => {
    expect(
      exportReportTone(
        report([check("default"), check("hover", "differs"), check("active")]),
      ),
    ).toBe("warning");
  });

  it("warns when a state cannot be checked", () => {
    expect(
      exportReportTone(
        report([
          check("default"),
          check("hover", "reference-unavailable"),
          check("active"),
        ]),
      ),
    ).toBe("warning");
  });

  it("does not report an empty or partial check as success", () => {
    expect(exportReportTone(report([]))).toBe("warning");

    expect(exportReportTone(report([check("default")]))).toBe("warning");
  });

  it("warns in forced-colors mode", () => {
    expect(
      exportReportTone({
        ...report([]),
        status: "forced-colors",
      }),
    ).toBe("warning");
  });
});
