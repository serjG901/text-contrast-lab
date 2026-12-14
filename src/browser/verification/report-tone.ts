import type { StatusTone } from "../../ui/status/status";

import type { ExportVerificationReport } from "./verify-export";

/**
 * Successful completion of an operation does not imply
 * that the checked export matched.
 */
export function exportReportTone(report: ExportVerificationReport): StatusTone {
  if (report.status === "forced-colors") {
    return "warning";
  }

  /*
   * The current verifier checks default, hover and active.
   * An empty or partial report is not a complete success.
   */
  if (report.checks.length !== 3) {
    return "warning";
  }

  return report.checks.every((check) => check.status === "matches")
    ? "success"
    : "warning";
}
