import { paletteVerificationFixtures } from "../../src/browser/palette/palette-verification-fixtures";

import type { PaletteAnalyticalExpectation } from "../../src/browser/palette/palette-verification-fixtures";

import { verifyPalettePaths } from "../../src/browser/palette/verify-palette-paths";

import type { PalettePathVerificationReport } from "../../src/browser/palette/verify-palette-paths";

import { comparePaletteReference } from "../../src/browser/palette/palette-consistency";

import type { PaletteObservationCheck } from "../../src/browser/palette/palette-consistency";

interface AnalyticalCheck {
  readonly expectation: PaletteAnalyticalExpectation;
  readonly batch: PaletteObservationCheck;
  readonly single: PaletteObservationCheck;
}

interface FixtureReport {
  readonly id: string;
  readonly paths: PalettePathVerificationReport;
  readonly analytical: readonly AnalyticalCheck[];
}

interface SuiteReport {
  readonly format: "text-contrast-lab/palette-path-suite";
  readonly version: 1;

  readonly status: "completed";
  readonly tolerance: number;

  readonly startedAt: string;
  readonly completedAt: string;
  readonly userAgent: string;

  readonly fixtures: readonly FixtureReport[];
}

function required<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);

  if (!element) {
    throw new Error(`Missing diagnostic element: ${id}`);
  }

  return element as T;
}

const toleranceElement = required<HTMLInputElement>("tolerance");

const runElement = required<HTMLButtonElement>("run");

const cancelElement = required<HTMLButtonElement>("cancel");

const downloadElement = required<HTMLButtonElement>("download");

const statusElement = required<HTMLElement>("status");
const summaryElement = required<HTMLElement>("summary");

const events = new AbortController();

let activeController: AbortController | null = null;
let sequence = 0;
let disposed = false;

let completedReport: SuiteReport | null = null;

function status(
  message: string,
  tone: "neutral" | "warning" | "error" = "neutral",
): void {
  statusElement.dataset.tone = tone;
  statusElement.textContent = message;
}

function updateControls(): void {
  const running = activeController !== null;

  runElement.disabled = running;
  cancelElement.disabled = !running;
  toleranceElement.disabled = running;

  /*
   * The last complete report remains downloadable during a new run.
   */
  downloadElement.disabled = completedReport === null;
}

function readTolerance(): number | null {
  const value = toleranceElement.valueAsNumber;

  const valid =
    toleranceElement.value.trim() !== "" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1;

  toleranceElement.setAttribute("aria-invalid", String(!valid));

  return valid ? value : null;
}

function assertCurrent(request: number, controller: AbortController): void {
  if (
    disposed ||
    sequence !== request ||
    activeController !== controller ||
    controller.signal.aborted
  ) {
    throw new DOMException("Diagnostic run cancelled", "AbortError");
  }
}

function analyticalChecks(
  report: PalettePathVerificationReport,
  expectations: readonly PaletteAnalyticalExpectation[],
): AnalyticalCheck[] {
  return expectations.map((expectation) => {
    const observation = report.checks.find(
      (check) =>
        check.colorId === expectation.colorId &&
        check.column === expectation.column &&
        check.state === expectation.state,
    );

    if (!observation) {
      throw new Error("missing-analytical-observation");
    }

    return {
      expectation,

      batch: comparePaletteReference(
        observation.batch,
        expectation,
        report.tolerance,
      ),

      single: comparePaletteReference(
        observation.single,
        expectation,
        report.tolerance,
      ),
    };
  });
}

function checkCounts(checks: readonly PaletteObservationCheck[]) {
  return {
    matches: checks.filter((check) => check.status === "matches").length,

    differs: checks.filter((check) => check.status === "differs").length,

    unavailable: checks.filter((check) => check.status === "unavailable")
      .length,
  };
}

function suiteSummary(report: SuiteReport) {
  return {
    format: report.format,
    version: report.version,

    tolerance: report.tolerance,
    startedAt: report.startedAt,
    completedAt: report.completedAt,
    userAgent: report.userAgent,

    fixtures: report.fixtures.map((fixture) => ({
      id: fixture.id,

      colors: fixture.paths.snapshot.colors.length,
      columnStateChecks: fixture.paths.checks.length,

      paths: fixture.paths.summary,

      analytical: {
        expectations: fixture.analytical.length,

        batch: checkCounts(fixture.analytical.map((check) => check.batch)),

        single: checkCounts(fixture.analytical.map((check) => check.single)),
      },
    })),
  };
}

function hasLimitations(report: SuiteReport): boolean {
  for (const fixture of report.fixtures) {
    for (const summary of Object.values(fixture.paths.summary)) {
      if (summary.differs > 0 || summary.unavailable > 0) {
        return true;
      }
    }

    for (const check of fixture.analytical) {
      if (
        check.batch.status !== "matches" ||
        check.single.status !== "matches"
      ) {
        return true;
      }
    }
  }

  return false;
}

async function run(): Promise<void> {
  if (disposed || activeController) return;

  const tolerance = readTolerance();

  if (tolerance === null) {
    status("Введите конечный допуск от 0 до 1.", "error");
    return;
  }

  const controller = new AbortController();
  const request = ++sequence;

  activeController = controller;
  updateControls();

  status("Подготовка диагностического набора…");

  try {
    const fixtures = paletteVerificationFixtures();

    const startedAt = new Date().toISOString();
    const reports: FixtureReport[] = [];

    for (let index = 0; index < fixtures.length; index += 1) {
      assertCurrent(request, controller);

      const fixture = fixtures[index];

      const paths = await verifyPalettePaths(fixture.snapshot, {
        signal: controller.signal,
        tolerance,

        onProgress: (progress) => {
          if (
            disposed ||
            controller.signal.aborted ||
            activeController !== controller ||
            sequence !== request
          ) {
            return;
          }

          const phase =
            progress.phase === "batch"
              ? "пакетный CSS"
              : "одиночный CSS и JS-reference";

          status(
            `Сцена ${index + 1} из ${fixtures.length}: ` +
              `${fixture.id}. ${phase}: ` +
              `${progress.completed} из ${progress.total}.`,
          );
        },
      });

      assertCurrent(request, controller);

      reports.push({
        id: fixture.id,
        paths,

        analytical: analyticalChecks(paths, fixture.expectations),
      });
    }

    assertCurrent(request, controller);

    const report: SuiteReport = {
      format: "text-contrast-lab/palette-path-suite",
      version: 1,

      status: "completed",
      tolerance,

      startedAt,
      completedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,

      fixtures: reports,
    };

    completedReport = report;

    summaryElement.textContent = JSON.stringify(suiteSummary(report), null, 2);

    if (hasLimitations(report)) {
      status(
        "Проверка завершена. Есть расхождения или недоступные сравнения. Смотрите сводку и полный JSON.",
        "warning",
      );
    } else {
      status(
        "Проверка завершена. Все сравнения совпали в пределах указанного допуска. Ограничения выборки сохраняются.",
      );
    }
  } catch (error) {
    if (disposed || sequence !== request) return;

    if (
      controller.signal.aborted ||
      (error instanceof Error && error.name === "AbortError")
    ) {
      status("Запуск отменён. Предыдущий завершённый отчёт сохранён.");
    } else {
      status(
        "Не удалось завершить проверку. Предыдущий отчёт сохранён. Подробности — в консоли.",
        "error",
      );

      console.error("Palette diagnostic failed:", error);
    }
  } finally {
    if (!disposed && sequence === request && activeController === controller) {
      activeController = null;
      updateControls();
    }
  }
}

function download(): void {
  const report = completedReport;
  if (!report) return;

  const blob = new Blob([JSON.stringify(report, null, 2)], {
    type: "application/json",
  });

  const url = URL.createObjectURL(blob);

  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "palette-path-verification.json";

  document.body.append(anchor);

  try {
    anchor.click();
  } finally {
    anchor.remove();

    /*
     * Delay revocation until the download action has been dispatched.
     */
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

runElement.addEventListener(
  "click",
  () => {
    void run();
  },
  { signal: events.signal },
);

cancelElement.addEventListener(
  "click",
  () => {
    activeController?.abort();
  },
  { signal: events.signal },
);

downloadElement.addEventListener("click", download, { signal: events.signal });

window.addEventListener(
  "pagehide",
  (event) => {
    /*
     * Preserve the stand when the page enters the back-forward cache.
     * Any running operation is still cancelled.
     */
    activeController?.abort();

    if (event.persisted) return;

    disposed = true;
    sequence += 1;

    events.abort();
    completedReport = null;
  },
  { signal: events.signal },
);

updateControls();
