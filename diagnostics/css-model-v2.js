import { MODELS, getSampleGroups } from "./fixtures-v2.js";

const $ = (selector) => document.querySelector(selector);

const TOLERANCE = 1e-6;
const EXAMPLE_LIMIT = 4;

const VARIANTS = [
  { id: "direct-down", mode: "direct", step: "down" },
  { id: "direct-up", mode: "direct", step: "up" },
  { id: "channel-down", mode: "channel", step: "down" },
  { id: "channel-up", mode: "channel", step: "up" },
  { id: "score-down", mode: "score", step: "down" },
  { id: "score-up", mode: "score", step: "up" },
  { id: "function-up", mode: "function", step: "up" },
];

const host = $("#probe-host");

let report = null;
let generatedStyle = null;

const nextFrame = () =>
  new Promise((resolve) => requestAnimationFrame(resolve));

function score(rgb, model) {
  const sum = model.weights.reduce((a, b) => a + b, 0);

  return (
    rgb.reduce(
      (result, channel, index) =>
        result + model.weights[index] * (channel / 255) ** model.exponent,
      0,
    ) / sum
  );
}

function scoreCSS(model) {
  const terms = model.weights.flatMap((weight, index) => {
    if (weight === 0) return [];

    const channel = "rgb"[index];
    const value =
      model.exponent === 1 ? channel : `pow(${channel}, ${model.exponent})`;

    return [weight === 1 ? value : `${weight} * ${value}`];
  });

  const denominator = model.weights
    .filter((weight) => weight !== 0)
    .join(" + ");

  return `(${terms.join(" + ")}) / (${denominator})`;
}

function channelCSS(value, threshold, step) {
  return step === "down"
    ? `calc(1 - clamp(0, round(down, (${value}) - ${threshold} + 1, 1), 1))`
    : `clamp(0, round(up, ${threshold} - (${value}), 1), 1)`;
}

function relativeCSS(background, channel) {
  return `color(from ${background} srgb ${channel} ${channel} ${channel} / 1)`;
}

function makeRule(model, variant, className) {
  const value = scoreCSS(model);
  const channel = channelCSS(value, model.threshold, variant.step);
  const direct = relativeCSS("var(--probe-bg)", channel);

  const supportValue = relativeCSS("red", channel);
  const syntaxAccepted = CSS.supports("color", supportValue);

  let declarations = "";
  let output = direct;

  if (variant.mode === "channel") {
    declarations = `--probe-channel: ${channel};`;
    output = relativeCSS("var(--probe-bg)", "var(--probe-channel)");
  }

  if (variant.mode === "score") {
    declarations = `
      --probe-score: calc(${value});
      --probe-channel: ${channelCSS(
        "var(--probe-score)",
        model.threshold,
        variant.step,
      )};
    `;

    output = relativeCSS("var(--probe-bg)", "var(--probe-channel)");
  }

  if (variant.mode === "function") {
    const name = `--tcl-v2-${className}`;

    return {
      syntaxAccepted,
      css: `
        @function ${name}(--bg) {
          result: ${relativeCSS("var(--bg)", channel)};
        }

        .${className} {
          color: #ff00ff;
          color: ${name}(var(--probe-bg));
        }
      `,
    };
  }

  return {
    syntaxAccepted,
    css: `
      .${className} {
        color: #ff00ff;
      }

      @supports (color: ${supportValue}) {
        .${className} {
          ${declarations}
          color: ${output};
        }
      }
    `,
  };
}

/*
 * Narrow reader for computed rgb()/rgba()/color(srgb ...).
 * Deliberately not a general-purpose CSS color parser.
 *
 * Crucially: no conversion into 8-bit Canvas pixels.
 */
function readComputed(element) {
  const serialized = getComputedStyle(element).color.trim();
  let channels = null;
  let alpha = 1;

  const srgb = serialized.match(/^color\(\s*srgb\s+(.+)\)$/i);
  const legacy = serialized.match(/^rgba?\((.+)\)$/i);

  function number(token, scale) {
    const value = token.trim();

    return value.endsWith("%")
      ? Number.parseFloat(value) / 100
      : Number(value) / scale;
  }

  if (srgb) {
    const [colorPart, alphaPart] = srgb[1].split("/");
    const parts = colorPart.trim().split(/\s+/);

    if (parts.length === 3) {
      channels = parts.map((part) => number(part, 1));
      if (alphaPart !== undefined) alpha = number(alphaPart, 1);
    }
  } else if (legacy) {
    const body = legacy[1].trim();

    if (body.includes(",")) {
      const parts = body.split(",").map((part) => part.trim());

      if (parts.length === 3 || parts.length === 4) {
        channels = parts.slice(0, 3).map((part) => number(part, 255));
        if (parts.length === 4) alpha = number(parts[3], 1);
      }
    } else {
      const [colorPart, alphaPart] = body.split("/");
      const parts = colorPart.trim().split(/\s+/);

      if (parts.length === 3) {
        channels = parts.map((part) => number(part, 255));
        if (alphaPart !== undefined) alpha = number(alphaPart, 1);
      }
    }
  }

  if (
    !channels ||
    !channels.every(Number.isFinite) ||
    !Number.isFinite(alpha)
  ) {
    return {
      status: "unparsed",
      serialized,
      channels: null,
      alpha: null,
      ink: null,
    };
  }

  let ink = null;

  if (alpha === 1 && channels.every((value) => value === 0)) {
    ink = "black";
  } else if (alpha === 1 && channels.every((value) => value === 1)) {
    ink = "white";
  }

  return {
    status: ink ? "binary" : "non-binary",
    serialized,
    channels,
    alpha,
    ink,
  };
}

function evaluateBatch(samples, className) {
  const fragment = document.createDocumentFragment();

  const elements = samples.map((sample) => {
    const element = document.createElement("span");

    element.className = className;
    element.textContent = "x";
    element.style.setProperty("--probe-bg", `rgb(${sample.join(" ")})`);

    fragment.append(element);
    return element;
  });

  host.append(fragment);

  const results = elements.map(readComputed);

  host.replaceChildren();
  return results;
}

function runControls() {
  const cases = [
    {
      id: "missing-variable",
      color: "var(--missing-color)",
      expected: null,
    },
    {
      id: "invalid-channel",
      color: "color(from red srgb calc(y) 0 0)",
      expected: null,
    },
    {
      id: "known-black",
      color: "color(srgb 0 0 0)",
      expected: "black",
    },
    {
      id: "known-white",
      color: "color(srgb 1 1 1)",
      expected: "white",
    },
    {
      id: "near-white-not-white",
      color: "color(srgb 0.999 0.999 0.999)",
      expected: null,
    },
    {
      id: "simple-function",
      color: "--tcl-v2-control()",
      expected: "white",
    },
  ];

  return cases.map((test) => {
    const element = document.createElement("span");

    element.textContent = "x";
    element.style.color = test.color;

    host.append(element);
    const actual = readComputed(element);
    element.remove();

    return {
      ...test,
      actual,
      passed: actual.status !== "unparsed" && actual.ink === test.expected,
    };
  });
}

function renderRow(result) {
  const fragment = $("#result-row").content.cloneNode(true);

  const values = {
    model: result.modelId,
    group: result.groupId,
    variant: result.variantId,
    total: result.total,
    invalid: result.invalid,
    mismatches: result.mismatches,
    outside: result.outsideTolerance,
    representationDifferences: result.representationDifferences,
    directUpDifferences: result.directUpDifferences,
  };

  for (const [key, value] of Object.entries(values)) {
    fragment.querySelector(`[data-key="${key}"]`).textContent = String(value);
  }

  $("#results").append(fragment);
}

function summarize(model, group, variant, actual, allActual, syntax) {
  const directId = `direct-${variant.step}`;
  const reference = allActual.get(directId);
  const directUp = allActual.get("direct-up");

  const result = {
    modelId: model.id,
    groupId: group.id,
    variantId: variant.id,
    expressionSyntaxAccepted: syntax,
    total: group.samples.length,
    invalid: 0,
    mismatches: 0,
    outsideTolerance: 0,
    representationDifferences: 0,
    directUpDifferences: 0,
    examples: [],
    samples: [],
  };

  group.samples.forEach((input, index) => {
    const value = score(input, model);
    const expected = value < model.threshold ? "white" : "black";
    const distance = Math.abs(value - model.threshold);
    const computed = actual[index];

    const mismatch = computed.ink !== null && computed.ink !== expected;
    const invalid = computed.ink === null;

    const sameTypeDifference =
      computed.ink !== null &&
      reference[index].ink !== null &&
      computed.ink !== reference[index].ink;

    const directUpDifference =
      computed.ink !== null &&
      directUp[index].ink !== null &&
      computed.ink !== directUp[index].ink;

    if (invalid) result.invalid++;

    if (mismatch) {
      result.mismatches++;
      if (distance > TOLERANCE) result.outsideTolerance++;
    }

    if (sameTypeDifference) result.representationDifferences++;
    if (directUpDifference) result.directUpDifferences++;

    const sample = {
      index,
      input,
      jsScore: value,
      thresholdDistance: distance,
      jsInk: expected,
      css: computed,
    };

    // Preserve every sample for exact cross-browser comparisons.
    result.samples.push(sample);

    if (
      (invalid || mismatch || sameTypeDifference || directUpDifference) &&
      result.examples.length < EXAMPLE_LIMIT
    ) {
      result.examples.push(sample);
    }
  });

  return result;
}

async function run() {
  $("#run").disabled = true;
  $("#download").disabled = true;
  $("#results").replaceChildren();
  $("#examples").textContent = "";
  host.replaceChildren();
  generatedStyle?.remove();

  report = {
    reportVersion: 2,
    suiteVersion: "css-model-probe-2",
    fixturesVersion: 1,
    createdAt: new Date().toISOString(),
    environment: {
      userAgent: navigator.userAgent,
      devicePixelRatio: window.devicePixelRatio,
      forcedColors: matchMedia("(forced-colors: active)").matches,
    },
    policy: {
      boundaryTolerance: TOLERANCE,
      expectedRule: "S < T => white; S >= T => black",
      classification: "computed serialized channels; no Canvas",
    },
    models: MODELS,
    controls: [],
    results: [],
  };

  try {
    if (report.environment.forcedColors) {
      throw new Error(
        "Активен forced-colors. Для этого диагностического запуска " +
          "отключите эмуляцию или системный режим. Стенд не обходит его автоматически.",
      );
    }

    const rules = ["@function --tcl-v2-control() { result: white; }"];

    const configurations = new Map();

    for (const model of MODELS) {
      for (const variant of VARIANTS) {
        const className = `v2-${model.id}-${variant.id}`;
        const rule = makeRule(model, variant, className);

        configurations.set(`${model.id}:${variant.id}`, {
          className,
          syntax: rule.syntaxAccepted,
        });

        rules.push(rule.css);
      }
    }

    generatedStyle = document.createElement("style");
    generatedStyle.textContent = rules.join("\n");
    document.head.append(generatedStyle);

    $("#generated-css").textContent = generatedStyle.textContent;

    report.controls = runControls();

    $("#controls").textContent = JSON.stringify(report.controls, null, 2);

    const functionControl = report.controls.find(
      (control) => control.id === "simple-function",
    );

    $("#function-status").textContent = functionControl.passed
      ? "Простая @function выполняется."
      : "Простая @function не дала ожидаемый результат.";

    const requiredControls = report.controls.filter(
      (control) => control.id !== "simple-function",
    );

    if (requiredControls.some((control) => !control.passed)) {
      throw new Error(
        "Не пройдены обязательные контроли чтения цвета. См. служебные проверки.",
      );
    }

    for (const model of MODELS) {
      for (const group of getSampleGroups(model)) {
        const allActual = new Map();

        for (const variant of VARIANTS) {
          $("#status").textContent =
            `${model.name} · ${group.name} · ${variant.id}`;

          const config = configurations.get(`${model.id}:${variant.id}`);

          allActual.set(
            variant.id,
            evaluateBatch(group.samples, config.className),
          );

          await nextFrame();
        }

        for (const variant of VARIANTS) {
          const config = configurations.get(`${model.id}:${variant.id}`);

          const result = summarize(
            model,
            group,
            variant,
            allActual.get(variant.id),
            allActual,
            config.syntax,
          );

          report.results.push(result);
          renderRow(result);
        }
      }
    }

    $("#examples").textContent = JSON.stringify(
      report.results
        .filter((result) => result.examples.length > 0)
        .map(({ samples, ...summary }) => summary),
      null,
      2,
    );

    $("#status").textContent =
      "Готово. Отчёт содержит результаты всех образцов, " +
      "а не только первые примеры расхождений.";
  } catch (error) {
    report.error = String(error);
    $("#status").textContent = String(error);
  } finally {
    host.replaceChildren();
    $("#run").disabled = false;
    $("#download").disabled = false;
  }
}

$("#run").addEventListener("click", () => {
  void run();
});

$("#download").addEventListener("click", () => {
  if (!report) return;

  const url = URL.createObjectURL(
    new Blob([JSON.stringify(report)], {
      type: "application/json",
    }),
  );

  const link = document.createElement("a");

  link.href = url;
  link.download = "text-contrast-lab-css-diagnostics-v2.json";

  document.body.append(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
