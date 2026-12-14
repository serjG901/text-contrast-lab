import type { ImportReport } from "./dtcg-import";

export type DtcgImportAction = "add" | "replace";

export type DtcgImportBlockReason =
  | "no-report"
  | "aborted"
  | "no-colors"
  | "partial-confirmation-required";

export interface DtcgImportAvailability {
  readonly partial: boolean;
  readonly allowed: boolean;
  readonly reason: DtcgImportBlockReason | null;
}

export interface DtcgImportRequest {
  readonly action: DtcgImportAction;

  /**
   * The complete accepted color subset from the reviewed report.
   * Not a filtered or paginated DOM selection.
   *
   * The receiver must validate and copy data at its own boundary.
   */
  readonly colors: ImportReport["colors"];

  /**
   * True only when the report contains errors or unsupported
   * features and the user explicitly accepted that partial result.
   */
  readonly partial: boolean;
}

/**
 * Product policy, not a DTCG conformance rule.
 *
 * Skipped non-color tokens are expected for a color-only importer.
 * They do not by themselves require partial-import confirmation.
 *
 * An aborted report is never actionable, even if a malformed
 * caller-supplied report happens to contain colors.
 */
export function dtcgImportAvailability(
  report: ImportReport | null,
  partialConfirmed: boolean,
): DtcgImportAvailability {
  if (report === null) {
    return {
      partial: false,
      allowed: false,
      reason: "no-report",
    };
  }

  const partial = report.errors.length > 0 || report.unsupported.length > 0;

  if (report.aborted) {
    return {
      partial,
      allowed: false,
      reason: "aborted",
    };
  }

  if (report.colors.length === 0) {
    return {
      partial,
      allowed: false,
      reason: "no-colors",
    };
  }

  if (partial && !partialConfirmed) {
    return {
      partial: true,
      allowed: false,
      reason: "partial-confirmation-required",
    };
  }

  return {
    partial,
    allowed: true,
    reason: null,
  };
}

/**
 * Rechecks the policy at the moment of the explicit action.
 *
 * Does not apply anything or claim operation success.
 * The component dispatches this request to its owner.
 */
export function createDtcgImportRequest(
  report: ImportReport | null,
  action: DtcgImportAction,
  partialConfirmed: boolean,
): DtcgImportRequest | null {
  const availability = dtcgImportAvailability(report, partialConfirmed);

  if (report === null || !availability.allowed) return null;

  return {
    action,
    colors: report.colors,
    partial: availability.partial,
  };
}
