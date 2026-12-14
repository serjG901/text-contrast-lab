import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const files = process.argv.slice(2);

if (files.length === 0) {
  console.error(
    "Использование: node scripts/summarize-css-report.mjs <отчёт.json|txt> [...]",
  );
  process.exitCode = 1;
} else {
  for (const file of files) {
    try {
      const text = await readFile(file, "utf8");
      const report = JSON.parse(text.replace(/^\uFEFF/, ""));

      if (
        report.suiteVersion !== "css-model-probe-2" ||
        !Array.isArray(report.results)
      ) {
        throw new Error("Ожидался отчёт css-model-probe-2.");
      }

      const summary = {
        ...report,
        exportKind: "summary",
        results: report.results.map(({ samples, ...result }) => ({
          ...result,
          omittedSampleCount: Array.isArray(samples) ? samples.length : 0,
        })),
      };

      const parsed = path.parse(file);
      const output = path.join(parsed.dir, `${parsed.name}.summary.txt`);

      await writeFile(output, JSON.stringify(summary, null, 2), "utf8");

      console.log(`Создан: ${output}`);
    } catch (error) {
      console.error(
        `${file}: ${error instanceof Error ? error.message : String(error)}`,
      );
      process.exitCode = 1;
    }
  }
}
