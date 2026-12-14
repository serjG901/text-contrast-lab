import { srgb, requireOpaque } from "../../domain/colors/srgb";

import type { ColorInput, SRGB } from "../../domain/colors/srgb";

import { copyConfiguration } from "../../domain/experiment/configuration";

import type {
  ExperimentConfiguration,
  WeightedVariant,
} from "../../domain/experiment/configuration";

import type { SampleGeometry } from "../../domain/experiment/presentation";

import type {
  Typography,
  GenericFont,
} from "../../domain/typography/typography";

import type { Scene, StateBackground } from "../../domain/scene/scene";

export const PROJECT_FORMAT = "text-contrast-lab/experiment";
export const PROJECT_VERSION = 1;
export const MAX_PROJECT_BYTES = 64 * 1024;

const MAX_DEPTH = 20;
const MAX_NODES = 2000;

export interface ProjectDocument {
  readonly format: typeof PROJECT_FORMAT;
  readonly version: typeof PROJECT_VERSION;
  readonly experiment: ExperimentConfiguration;
}

export type ProjectErrorCode =
  | "invalid-json"
  | "too-large"
  | "too-complex"
  | "invalid-document"
  | "unsupported-version"
  | "text-too-long"
  | "segmentation-unavailable";

export class ProjectFormatError extends Error {
  constructor(
    public readonly code: ProjectErrorCode,
    public readonly path = "$",
  ) {
    super(`${code}: ${path}`);
    this.name = "ProjectFormatError";
  }
}

type ObjectValue = Record<string, unknown>;

function invalid(path: string): never {
  throw new ProjectFormatError("invalid-document", path);
}

function object(value: unknown, path: string): ObjectValue {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return invalid(path);
  }

  return value as ObjectValue;
}

function number(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return invalid(path);
  }

  return value;
}

function boolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") {
    return invalid(path);
  }

  return value;
}

function string(value: unknown, path: string, maxLength = 2048): string {
  if (typeof value !== "string" || value.length > maxLength) {
    return invalid(path);
  }

  return value;
}

function choice<T extends string>(
  value: unknown,
  allowed: readonly T[],
  path: string,
): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    return invalid(path);
  }

  return value as T;
}

function triple(value: unknown, path: string): [number, number, number] {
  if (!Array.isArray(value) || value.length !== 3) {
    return invalid(path);
  }

  return [
    number(value[0], `${path}[0]`),
    number(value[1], `${path}[1]`),
    number(value[2], `${path}[2]`),
  ];
}

/**
 * Bounds traversal before interpreting the schema.
 * Iterative traversal avoids recursive validation of deep input.
 */
function checkComplexity(value: unknown): void {
  const pending: Array<{ value: unknown; depth: number }> = [
    { value, depth: 0 },
  ];

  let nodes = 0;

  while (pending.length > 0) {
    const current = pending.pop()!;

    nodes++;

    if (nodes > MAX_NODES || current.depth > MAX_DEPTH) {
      throw new ProjectFormatError("too-complex");
    }

    if (current.value !== null && typeof current.value === "object") {
      for (const child of Object.values(current.value)) {
        pending.push({
          value: child,
          depth: current.depth + 1,
        });
      }
    }
  }
}

function readColor(value: unknown, path: string): SRGB {
  const input = object(value, path);

  if (input.space !== "srgb") {
    return invalid(`${path}.space`);
  }

  return srgb(
    triple(input.channels, `${path}.channels`),
    number(input.alpha, `${path}.alpha`),
  );
}

function readInput(value: unknown, path: string): ColorInput {
  const input = object(value, path);

  return {
    notation: string(input.notation, `${path}.notation`),
    color: readColor(input.color, `${path}.color`),
  };
}

function readStateBackground(value: unknown, path: string): StateBackground {
  const input = object(value, path);

  switch (input.kind) {
    case "default":
      return { kind: "default" };

    case "shade":
      return {
        kind: "shade",
        amount: number(input.amount, `${path}.amount`),
      };

    case "color":
      return {
        kind: "color",
        input: readInput(input.input, `${path}.input`),
      };

    default:
      return invalid(`${path}.kind`);
  }
}

function readScene(value: unknown, path: string): Scene {
  const input = object(value, path);
  const states = object(input.states, `${path}.states`);

  return {
    backdrop: requireOpaque(readColor(input.backdrop, `${path}.backdrop`)),

    background: readInput(input.background, `${path}.background`),

    states: {
      hover: readStateBackground(states.hover, `${path}.states.hover`),

      active: readStateBackground(states.active, `${path}.states.active`),
    },
  };
}

function readVariant(value: unknown, path: string): WeightedVariant {
  const input = object(value, path);

  const model = object(input.model, `${path}.model`);
  const power = object(model.power, `${path}.model.power`);
  const paints = object(input.paints, `${path}.paints`);

  if (model.kind !== "weighted-rgb" || model.version !== 1) {
    return invalid(`${path}.model`);
  }

  return {
    model: {
      kind: "weighted-rgb",
      version: 1,

      weights: triple(model.weights, `${path}.model.weights`),

      threshold: number(model.threshold, `${path}.model.threshold`),

      power: {
        enabled: boolean(power.enabled, `${path}.model.power.enabled`),

        exponent: number(power.exponent, `${path}.model.power.exponent`),
      },
    },

    paints: {
      light: requireOpaque(readColor(paints.light, `${path}.paints.light`)),

      dark: requireOpaque(readColor(paints.dark, `${path}.paints.dark`)),
    },
  };
}

function readGeometry(value: unknown, path: string): SampleGeometry {
  const input = object(value, path);
  const padding = object(input.padding, `${path}.padding`);
  const shadow = object(input.shadow, `${path}.shadow`);

  return {
    padding: {
      top: number(padding.top, `${path}.padding.top`),
      right: number(padding.right, `${path}.padding.right`),
      bottom: number(padding.bottom, `${path}.padding.bottom`),
      left: number(padding.left, `${path}.padding.left`),
    },

    radius: number(input.radius, `${path}.radius`),

    sceneWidth: number(input.sceneWidth, `${path}.sceneWidth`),

    width: choice(input.width, ["content", "fill"], `${path}.width`),

    shadow: {
      enabled: boolean(shadow.enabled, `${path}.shadow.enabled`),

      offsetX: number(shadow.offsetX, `${path}.shadow.offsetX`),
      offsetY: number(shadow.offsetY, `${path}.shadow.offsetY`),
      blur: number(shadow.blur, `${path}.shadow.blur`),
      spread: number(shadow.spread, `${path}.shadow.spread`),

      color: readColor(shadow.color, `${path}.shadow.color`),
    },
  };
}

const GENERIC_FONTS: readonly GenericFont[] = [
  "system-ui",
  "sans-serif",
  "serif",
  "monospace",
];

function readTypography(value: unknown, path: string): Typography {
  const input = object(value, path);
  const font = object(input.font, `${path}.font`);

  let selectedFont: Typography["font"];

  if (font.kind === "generic") {
    selectedFont = {
      kind: "generic",

      family: choice(font.family, GENERIC_FONTS, `${path}.font.family`),
    };
  } else if (font.kind === "named") {
    selectedFont = {
      kind: "named",

      name: string(font.name, `${path}.font.name`, 400),

      fallback: choice(font.fallback, GENERIC_FONTS, `${path}.font.fallback`),
    };
  } else if (font.kind === "local") {
    const description = object(font.description, `${path}.font.description`);

    let weight: number | readonly [number, number];

    if (typeof description.weight === "number") {
      weight = number(description.weight, `${path}.font.description.weight`);
    } else {
      const range = description.weight;

      if (!Array.isArray(range) || range.length !== 2) {
        return invalid(`${path}.font.description.weight`);
      }

      weight = [
        number(range[0], `${path}.font.description.weight[0]`),
        number(range[1], `${path}.font.description.weight[1]`),
      ];
    }

    if (description.style !== "normal") {
      return invalid(`${path}.font.description.style`);
    }

    selectedFont = {
      kind: "local",

      fallback: choice(font.fallback, GENERIC_FONTS, `${path}.font.fallback`),

      description: {
        fileName: string(
          description.fileName,
          `${path}.font.description.fileName`,
          1024,
        ),

        fileSize: number(
          description.fileSize,
          `${path}.font.description.fileSize`,
        ),

        style: "normal",
        weight,
      },
    };
  } else if (font.kind === "google") {
    const description = object(font.description, `${path}.font.description`);

    selectedFont = {
      kind: "google",

      fallback: choice(font.fallback, GENERIC_FONTS, `${path}.font.fallback`),

      description: {
        family: string(
          description.family,
          `${path}.font.description.family`,
          400,
        ),

        requestedWeight: number(
          description.requestedWeight,
          `${path}.font.description.requestedWeight`,
        ),
      },
    };
  } else {
    return invalid(`${path}.font.kind`);
  }

  return {
    font: selectedFont,

    size: number(input.size, `${path}.size`),
    weight: number(input.weight, `${path}.weight`),
    lineHeight: number(input.lineHeight, `${path}.lineHeight`),

    alignment:
      input.alignment === undefined
        ? "start"
        : choice(
            input.alignment,
            ["start", "center", "end"],
            `${path}.alignment`,
          ),
  };
}

function checkContentLength(label: string, text: string): void {
  if (typeof Intl.Segmenter !== "function") {
    throw new ProjectFormatError("segmentation-unavailable");
  }

  const segmenter = new Intl.Segmenter(undefined, {
    granularity: "grapheme",
  });

  if (Array.from(segmenter.segment(label)).length > 32) {
    throw new ProjectFormatError(
      "text-too-long",
      "$.experiment.presentation.content.label",
    );
  }

  if (Array.from(segmenter.segment(text)).length > 512) {
    throw new ProjectFormatError(
      "text-too-long",
      "$.experiment.presentation.content.text",
    );
  }
}

/**
 * Parses an unknown document into an allowlisted configuration.
 *
 * Unknown properties are not copied into the accepted result.
 * No source object is merged into application state.
 */
export function readProject(value: unknown): ExperimentConfiguration {
  checkComplexity(value);

  try {
    const document = object(value, "$");

    if (document.format !== PROJECT_FORMAT) {
      return invalid("$.format");
    }

    if (document.version !== PROJECT_VERSION) {
      throw new ProjectFormatError("unsupported-version", "$.version");
    }

    const input = object(document.experiment, "$.experiment");

    if (input.version !== 2) {
      throw new ProjectFormatError(
        "unsupported-version",
        "$.experiment.version",
      );
    }

    const presentation = object(
      input.presentation,
      "$.experiment.presentation",
    );

    const geometry = object(
      presentation.geometry,
      "$.experiment.presentation.geometry",
    );

    const content = object(
      presentation.content,
      "$.experiment.presentation.content",
    );

    const viewing = object(input.viewing, "$.experiment.viewing");

    const label = string(
      content.label,
      "$.experiment.presentation.content.label",
      MAX_PROJECT_BYTES,
    );

    const text = string(
      content.text,
      "$.experiment.presentation.content.text",
      MAX_PROJECT_BYTES,
    );

    checkContentLength(label, text);

    const configuration: ExperimentConfiguration = {
      version: 2,

      scene: readScene(input.scene, "$.experiment.scene"),

      textPolicy: choice(
        input.textPolicy,
        ["preserve-default", "recalculate"],
        "$.experiment.textPolicy",
      ),

      current: readVariant(input.current, "$.experiment.current"),

      pinned:
        input.pinned === null
          ? null
          : readVariant(input.pinned, "$.experiment.pinned"),

      presentation: {
        kind: choice(
          presentation.kind,
          ["block", "tag", "button"],
          "$.experiment.presentation.kind",
        ),

        geometry: {
          block: readGeometry(
            geometry.block,
            "$.experiment.presentation.geometry.block",
          ),

          tag: readGeometry(
            geometry.tag,
            "$.experiment.presentation.geometry.tag",
          ),

          button: readGeometry(
            geometry.button,
            "$.experiment.presentation.geometry.button",
          ),
        },

        typography: readTypography(
          presentation.typography,
          "$.experiment.presentation.typography",
        ),

        content: { label, text },

        customLabel: boolean(
          presentation.customLabel,
          "$.experiment.presentation.customLabel",
        ),

        customText: boolean(
          presentation.customText,
          "$.experiment.presentation.customText",
        ),
      },

      viewing: {
        state: choice(
          viewing.state,
          ["default", "hover", "active"],
          "$.experiment.viewing.state",
        ),

        interactiveStates: boolean(
          viewing.interactiveStates,
          "$.experiment.viewing.interactiveStates",
        ),
      },
    };

    /*
     * Domain validation checks numerical ranges and
     * cross-field model constraints after structural parsing.
     */
    return copyConfiguration(configuration);
  } catch (error) {
    if (error instanceof ProjectFormatError) {
      throw error;
    }

    /*
     * Domain exceptions are converted into a stable format error.
     * Internal exception messages are not a localization contract.
     */
    throw new ProjectFormatError("invalid-document");
  }
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

export function parseProjectJSON(text: string): ExperimentConfiguration {
  if (byteLength(text) > MAX_PROJECT_BYTES) {
    throw new ProjectFormatError("too-large");
  }

  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch {
    throw new ProjectFormatError("invalid-json");
  }

  return readProject(value);
}

export function serializeProjectJSON(
  configuration: ExperimentConfiguration,
  pretty = true,
): string {
  /*
   * Pass our own data through the same allowlist and validation.
   * Additional runtime properties cannot leak into the export.
   */
  const experiment = readProject({
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    experiment: configuration,
  });

  const document: ProjectDocument = {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    experiment,
  };

  const text = JSON.stringify(document, null, pretty ? 2 : undefined);

  if (byteLength(text) > MAX_PROJECT_BYTES) {
    throw new ProjectFormatError("too-large");
  }

  return text;
}
