import { srgb, toCSS } from "../../domain/colors/srgb";
import type { SRGB } from "../../domain/colors/srgb";
import { MAX_PALETTE_COLORS } from "../../domain/palette/palette";
import type { PaletteColor } from "../../domain/palette/palette";

export type TokenPath = readonly string[];

export interface ImportedColor extends PaletteColor {
  /** Source identity within the imported document. */
  readonly path: TokenPath;
}

export type DiagnosticCode =
  | "input-not-string"
  | "invalid-limits"
  | "invalid-json"
  | "invalid-document-root"
  | "input-size-limit"
  | "depth-limit"
  | "node-limit"
  | "color-limit"
  | "reference-step-limit"
  | "reference-depth-limit"
  | "invalid-group-entry"
  | "mixed-token-and-group"
  | "invalid-name"
  | "invalid-root-token"
  | "invalid-type"
  | "missing-token-type"
  | "invalid-description"
  | "invalid-extensions"
  | "invalid-deprecated"
  | "unsupported-property"
  | "unsupported-group-extension"
  | "unsupported-json-pointer"
  | "unsupported-color-space"
  | "unsupported-missing-component"
  | "unsupported-reference-target"
  | "invalid-reference"
  | "invalid-reference-target"
  | "invalid-property-reference"
  | "reference-not-found"
  | "reference-cycle"
  | "reference-type-mismatch"
  | "reference-target-invalid"
  | "invalid-color-value"
  | "missing-color-space"
  | "invalid-color-space"
  | "missing-components"
  | "invalid-components"
  | "invalid-component"
  | "component-out-of-range"
  | "invalid-alpha"
  | "invalid-hex";

export interface Diagnostic {
  readonly code: DiagnosticCode;
  /** Source token/group path; [] means the document root. */
  readonly path: TokenPath;
}

export interface ImportReport {
  readonly colors: readonly ImportedColor[];
  readonly errors: readonly Diagnostic[];
  readonly unsupported: readonly Diagnostic[];
  readonly skippedNonColorTokens: number;
  /** A resource limit or invalid document prevented completion. */
  readonly aborted: boolean;
}

export interface ImportLimits {
  /** UTF-16 code units, checked before JSON.parse. */
  readonly maxInputCodeUnits: number;
  /** JSON container nesting, checked before JSON.parse. */
  readonly maxDepth: number;
  /** Every JSON value, including metadata. */
  readonly maxNodes: number;
  readonly maxColors: number;
  /** Alias edges examined across the whole document. */
  readonly maxReferenceSteps: number;
  /** Alias edges in a chain, including cached suffixes. */
  readonly maxReferenceDepth: number;
}

/** Product limits, not DTCG requirements. Callers may only lower them. */
export const DEFAULT_DTCG_LIMITS: Readonly<ImportLimits> = Object.freeze({
  maxInputCodeUnits: 1_000_000,
  maxDepth: 64,
  maxNodes: 100_000,
  maxColors: MAX_PALETTE_COLORS,
  maxReferenceSteps: 24_000,
  maxReferenceDepth: 128,
});

type JsonObject = Record<string, unknown>;

interface ProblemDetails {
  readonly code: DiagnosticCode;
  readonly type?: string;
  readonly depth: number;
}

type Problem =
  | (ProblemDetails & { readonly kind: "error" })
  | (ProblemDetails & { readonly kind: "unsupported" });

type Resolution =
  | Problem
  | {
      readonly kind: "color";
      readonly type: "color";
      readonly color: SRGB;
      readonly depth: number;
    }
  | {
      readonly kind: "non-color";
      readonly type: string;
      readonly depth: number;
    };

interface Token {
  readonly path: string[];
  /** Does not include a group's default type. */
  readonly explicitType: string | undefined;
  readonly reference: string[] | undefined;
  result: Resolution | undefined;
}

type Target =
  | { readonly kind: "token"; readonly token: Token }
  | { readonly kind: "problem"; readonly problem: Problem };

const TYPES = new Set([
  "color",
  "dimension",
  "fontFamily",
  "fontWeight",
  "duration",
  "cubicBezier",
  "number",
  "strokeStyle",
  "border",
  "transition",
  "shadow",
  "gradient",
  "typography",
]);

const COLOR_SPACES = new Set([
  "srgb",
  "srgb-linear",
  "hsl",
  "hwb",
  "lab",
  "lch",
  "oklab",
  "oklch",
  "display-p3",
  "a98-rgb",
  "prophoto-rgb",
  "rec2020",
  "xyz-d65",
  "xyz-d50",
]);

const METADATA = new Set([
  "$type",
  "$description",
  "$extensions",
  "$deprecated",
]);

const VALUE_PROPERTIES = new Set(["colorSpace", "components", "alpha", "hex"]);

function own(object: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pathKey(path: TokenPath): string {
  return JSON.stringify(path);
}

function issue(code: DiagnosticCode, path: TokenPath): Diagnostic {
  return { code, path: [...path] };
}

function problem(
  kind: Problem["kind"],
  code: DiagnosticCode,
  type?: string,
  depth = 0,
): Problem {
  if (kind === "error") {
    return { kind: "error", code, type, depth };
  }

  return { kind: "unsupported", code, type, depth };
}

class LimitHit extends Error {
  constructor(readonly code: DiagnosticCode) {
    super(code);
  }
}

function aborted(code: DiagnosticCode): ImportReport {
  return {
    colors: [],
    errors: [issue(code, [])],
    unsupported: [],
    skippedNonColorTokens: 0,
    aborted: true,
  };
}

function readLimits(options: Partial<ImportLimits>): ImportLimits | undefined {
  if (!isObject(options)) return undefined;

  const keys = Object.keys(DEFAULT_DTCG_LIMITS) as (keyof ImportLimits)[];

  for (const key of Object.keys(options)) {
    if (!own(DEFAULT_DTCG_LIMITS, key)) return undefined;
  }

  const result: { -readonly [K in keyof ImportLimits]: number } = {
    ...DEFAULT_DTCG_LIMITS,
  };

  for (const key of keys) {
    if (!own(options, key)) continue;

    const value = options[key];

    if (
      typeof value !== "number" ||
      !Number.isSafeInteger(value) ||
      value < 1 ||
      value > DEFAULT_DTCG_LIMITS[key]
    ) {
      return undefined;
    }

    result[key] = value;
  }

  return result;
}

/** Nesting guard only; JSON.parse remains responsible for syntax. */
function checkTextDepth(text: string, limit: number): void {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }

      continue;
    }

    if (character === '"') {
      inString = true;
    } else if (character === "{" || character === "[") {
      depth += 1;
      if (depth > limit) throw new LimitHit("depth-limit");
    } else if (character === "}" || character === "]") {
      depth -= 1;
    }
  }
}

function checkNodeCount(root: unknown, limit: number): void {
  const stack: unknown[] = [root];
  let count = 1;

  while (stack.length > 0) {
    const value = stack.pop();

    if (Array.isArray(value)) {
      count += value.length;
      if (count > limit) throw new LimitHit("node-limit");

      for (const child of value) stack.push(child);
    } else if (isObject(value)) {
      const keys = Object.keys(value);
      count += keys.length;
      if (count > limit) throw new LimitHit("node-limit");

      for (const key of keys) stack.push(value[key]);
    }
  }
}

function metadataError(object: JsonObject): DiagnosticCode | undefined {
  if (own(object, "$description") && typeof object.$description !== "string") {
    return "invalid-description";
  }

  if (own(object, "$extensions") && !isObject(object.$extensions)) {
    return "invalid-extensions";
  }

  if (
    own(object, "$deprecated") &&
    typeof object.$deprecated !== "boolean" &&
    typeof object.$deprecated !== "string"
  ) {
    return "invalid-deprecated";
  }

  return undefined;
}

/** Called on a token value, never on token/group metadata. */
function hasJsonPointer(root: unknown): boolean {
  const stack: unknown[] = [root];

  while (stack.length > 0) {
    const value = stack.pop();

    if (Array.isArray(value)) {
      for (const child of value) stack.push(child);
    } else if (isObject(value)) {
      if (own(value, "$ref")) return true;

      for (const key of Object.keys(value)) {
        stack.push(value[key]);
      }
    }
  }

  return false;
}

function validName(name: string): boolean {
  return !name.startsWith("$") && !/[.{}]/.test(name);
}

/**
 * Whole-token curly reference.
 * Do not trim names: spaces are allowed by Format §5.1.1.
 * $root is the reserved token-name exception.
 */
function parseReference(value: string): string[] | undefined {
  if (!value.startsWith("{") || !value.endsWith("}")) return undefined;

  const body = value.slice(1, -1);
  if (/[{}]/.test(body)) return undefined;

  const segments = body.split(".");

  if (
    segments.some(
      (segment, index) =>
        segment.startsWith("$") &&
        !(segment === "$root" && index === segments.length - 1),
    )
  ) {
    return undefined;
  }

  return segments;
}

function literalColor(value: unknown): Resolution {
  const invalid = (code: DiagnosticCode): Problem =>
    problem("error", code, "color");

  const unsupported = (code: DiagnosticCode): Problem =>
    problem("unsupported", code, "color");

  if (hasJsonPointer(value)) {
    return unsupported("unsupported-json-pointer");
  }

  if (!isObject(value)) return invalid("invalid-color-value");

  for (const key of Object.keys(value)) {
    if (!VALUE_PROPERTIES.has(key)) {
      return unsupported("unsupported-property");
    }
  }

  if (!own(value, "colorSpace")) return invalid("missing-color-space");

  if (typeof value.colorSpace !== "string") {
    return invalid("invalid-color-space");
  }

  if (!own(value, "components")) return invalid("missing-components");

  if (!Array.isArray(value.components)) {
    return invalid("invalid-components");
  }

  const alpha = own(value, "alpha") ? value.alpha : 1;

  if (
    typeof alpha !== "number" ||
    !Number.isFinite(alpha) ||
    alpha < 0 ||
    alpha > 1
  ) {
    return invalid("invalid-alpha");
  }

  if (
    own(value, "hex") &&
    (typeof value.hex !== "string" || !/^#[a-fA-F0-9]{6}$/.test(value.hex))
  ) {
    return invalid("invalid-hex");
  }

  let missing = false;

  for (const component of value.components as unknown[]) {
    if (component === "none") {
      missing = true;
    } else if (typeof component === "string" && /[{}]/.test(component)) {
      return invalid("invalid-property-reference");
    } else if (typeof component !== "number" || !Number.isFinite(component)) {
      return invalid("invalid-component");
    }
  }

  if (!COLOR_SPACES.has(value.colorSpace)) {
    return invalid("invalid-color-space");
  }

  /*
   * Only common color-object checks were performed for other spaces.
   * Do not claim their coordinate counts or ranges were validated.
   */
  if (value.colorSpace !== "srgb") {
    return unsupported("unsupported-color-space");
  }

  if (value.components.length !== 3) {
    return invalid("invalid-components");
  }

  for (const component of value.components as unknown[]) {
    if (typeof component === "number" && (component < 0 || component > 1)) {
      return invalid("component-out-of-range");
    }
  }

  if (missing) return unsupported("unsupported-missing-component");

  const components = value.components as number[];

  return {
    kind: "color",
    type: "color",
    color: srgb([components[0], components[1], components[2]], alpha),
    depth: 0,
  };
}

function displayName(path: TokenPath): string {
  return Array.from(path.join(" / ")).slice(0, 100).join("");
}

export function importDtcgColors(
  text: string,
  options: Partial<ImportLimits> = {},
): ImportReport {
  if (typeof text !== "string") return aborted("input-not-string");

  const limits = readLimits(options);
  if (!limits) return aborted("invalid-limits");

  if (text.length > limits.maxInputCodeUnits) {
    return aborted("input-size-limit");
  }

  try {
    checkTextDepth(text, limits.maxDepth);

    let root: unknown;

    try {
      root = JSON.parse(text) as unknown;
    } catch {
      return aborted("invalid-json");
    }

    checkNodeCount(root, limits.maxNodes);

    if (!isObject(root) || own(root, "$value")) {
      return aborted("invalid-document-root");
    }

    return readDocument(root, limits);
  } catch (error) {
    if (error instanceof LimitHit) {
      // Resource exhaustion never exposes a partial accepted palette.
      return aborted(error.code);
    }

    throw error;
  }
}

function readDocument(root: JsonObject, limits: ImportLimits): ImportReport {
  const errors: Diagnostic[] = [];
  const unsupported: Diagnostic[] = [];
  const tokens: Token[] = [];
  const byPath = new Map<string, Token>();
  const groups = new Set<string>();
  const blocked = new Map<string, Problem>();

  function block(
    path: string[],
    kind: Problem["kind"],
    code: DiagnosticCode,
    type?: string,
  ): void {
    blocked.set(pathKey(path), problem(kind, code, type));
    (kind === "error" ? errors : unsupported).push(issue(code, path));
  }

  const stack: {
    object: JsonObject;
    path: string[];
    inheritedType: string | undefined;
  }[] = [{ object: root, path: [], inheritedType: undefined }];

  while (stack.length > 0) {
    const { object, path, inheritedType } = stack.pop()!;
    const isToken = own(object, "$value");

    if (isToken && Object.keys(object).some((key) => !key.startsWith("$"))) {
      block(path, "error", "mixed-token-and-group");
      continue;
    }

    const metadataProblem = metadataError(object);

    if (metadataProblem) {
      block(path, "error", metadataProblem);
      continue;
    }

    let explicitType: string | undefined;

    if (own(object, "$type")) {
      if (typeof object.$type !== "string" || !TYPES.has(object.$type)) {
        block(path, "error", "invalid-type");
        continue;
      }

      explicitType = object.$type;
    }

    /*
     * Exact subtree boundary: this object and its descendants.
     * Siblings are independent and remain eligible for extraction.
     */
    if (own(object, "$ref")) {
      block(path, "unsupported", "unsupported-json-pointer", explicitType);
      continue;
    }

    if (own(object, "$extends")) {
      block(path, "unsupported", "unsupported-group-extension", explicitType);
      continue;
    }

    const unknownReserved = Object.keys(object).find(
      (key) =>
        key.startsWith("$") &&
        !METADATA.has(key) &&
        !(isToken && key === "$value") &&
        !(!isToken && key === "$root"),
    );

    if (unknownReserved !== undefined) {
      block(path, "unsupported", "unsupported-property", explicitType);
      continue;
    }

    if (isToken) {
      const value = object.$value;
      let reference: string[] | undefined;
      let result: Resolution | undefined;

      if (typeof value === "string" && /[{}]/.test(value)) {
        reference = parseReference(value);

        if (!reference) {
          result = problem("error", "invalid-reference", explicitType);
        }

        // An untyped alias uses its target type, not inheritedType.
      } else {
        const type = explicitType ?? inheritedType;

        if (type === undefined) {
          result = problem("error", "missing-token-type");
        } else if (type === "color") {
          result = literalColor(value);
        } else {
          // No claim to validate non-color token values.
          result = { kind: "non-color", type, depth: 0 };
        }
      }

      const token: Token = {
        path,
        explicitType,
        reference,
        result,
      };

      tokens.push(token);
      byPath.set(pathKey(path), token);
      continue;
    }

    groups.add(pathKey(path));

    const groupType = explicitType ?? inheritedType;
    const local: typeof stack = [];
    const roots: typeof stack = [];
    const nested: typeof stack = [];

    for (const key of Object.keys(object)) {
      if (METADATA.has(key)) continue;

      const childPath = [...path, key];
      const child = object[key];

      if (key !== "$root" && !validName(key)) {
        block(childPath, "error", "invalid-name");
        continue;
      }

      if (!isObject(child)) {
        block(
          childPath,
          "error",
          key === "$root" ? "invalid-root-token" : "invalid-group-entry",
        );
        continue;
      }

      if (key === "$root" && !own(child, "$value")) {
        block(
          childPath,
          own(child, "$ref") ? "unsupported" : "error",
          own(child, "$ref")
            ? "unsupported-json-pointer"
            : "invalid-root-token",
        );
        continue;
      }

      const entry = {
        object: child,
        path: childPath,
        inheritedType: groupType,
      };

      if (key === "$root") {
        roots.push(entry);
      } else if (own(child, "$value")) {
        local.push(entry);
      } else {
        nested.push(entry);
      }
    }

    // Format §6.7.1; extension regions have already been blocked.
    const ordered = [...local, ...roots, ...nested];

    for (let index = ordered.length - 1; index >= 0; index -= 1) {
      stack.push(ordered[index]);
    }
  }

  function findTarget(path: string[]): Target {
    for (let length = 0; length <= path.length; length += 1) {
      const entry = blocked.get(pathKey(path.slice(0, length)));

      if (entry) return { kind: "problem", problem: entry };
    }

    const target = byPath.get(pathKey(path));

    if (target) return { kind: "token", token: target };

    if (groups.has(pathKey(path))) {
      return {
        kind: "problem",
        problem: problem("error", "invalid-reference-target"),
      };
    }

    // Curly references cannot navigate inside token values/properties.
    for (let length = 0; length < path.length; length += 1) {
      if (byPath.has(pathKey(path.slice(0, length)))) {
        return {
          kind: "problem",
          problem: problem("error", "invalid-reference-target"),
        };
      }
    }

    return {
      kind: "problem",
      problem: problem("error", "reference-not-found"),
    };
  }

  let referenceSteps = 0;

  function resolve(start: Token): Resolution {
    if (start.result) return start.result;

    const chain: Token[] = [];
    const positions = new Map<Token, number>();
    let current = start;

    while (!current.result) {
      const cycleStart = positions.get(current);

      if (cycleStart !== undefined) {
        for (let index = cycleStart; index < chain.length; index += 1) {
          const member = chain[index];

          member.result = problem(
            "error",
            "reference-cycle",
            member.explicitType,
          );
        }

        break;
      }

      positions.set(current, chain.length);
      chain.push(current);

      if (chain.length > limits.maxReferenceDepth) {
        throw new LimitHit("reference-depth-limit");
      }

      referenceSteps += 1;

      if (referenceSteps > limits.maxReferenceSteps) {
        throw new LimitHit("reference-step-limit");
      }

      const target = findTarget(current.reference!);

      if (target.kind === "problem") {
        const cause = target.problem;

        const code: DiagnosticCode =
          cause.kind === "unsupported"
            ? "unsupported-reference-target"
            : cause.code === "reference-not-found" ||
                cause.code === "invalid-reference-target"
              ? cause.code
              : "reference-target-invalid";

        current.result = problem(cause.kind, code, current.explicitType);
        break;
      }

      current = target.token;
    }

    for (let index = chain.length - 1; index >= 0; index -= 1) {
      const token = chain[index];
      if (token.result) continue;

      const target = byPath.get(pathKey(token.reference!))!;
      const resolved = target.result!;
      const depth = resolved.depth + 1;

      if (depth > limits.maxReferenceDepth) {
        throw new LimitHit("reference-depth-limit");
      }

      if (
        token.explicitType !== undefined &&
        resolved.type !== undefined &&
        token.explicitType !== resolved.type
      ) {
        token.result = problem(
          "error",
          "reference-type-mismatch",
          token.explicitType,
          depth,
        );
      } else if (resolved.kind === "error") {
        token.result = problem(
          "error",
          "reference-target-invalid",
          token.explicitType ?? resolved.type,
          depth,
        );
      } else if (resolved.kind === "unsupported") {
        token.result = problem(
          "unsupported",
          "unsupported-reference-target",
          token.explicitType ?? resolved.type,
          depth,
        );
      } else if (resolved.kind === "non-color") {
        token.result = {
          kind: "non-color",
          type: resolved.type,
          depth,
        };
      } else {
        token.result = {
          kind: "color",
          type: "color",
          color: resolved.color,
          depth,
        };
      }
    }

    return start.result!;
  }

  const colors: ImportedColor[] = [];
  let skippedNonColorTokens = 0;

  for (const token of tokens) {
    const result = resolve(token);

    if (result.kind === "error") {
      errors.push(issue(result.code, token.path));
    } else if (result.kind === "unsupported") {
      unsupported.push(issue(result.code, token.path));
    } else if (result.kind === "non-color") {
      skippedNonColorTokens += 1;
    } else {
      if (colors.length >= limits.maxColors) {
        throw new LimitHit("color-limit");
      }

      const color = srgb(result.color.channels, result.color.alpha);

      colors.push({
        id: `dtcg-${colors.length}`,
        name: displayName(token.path),
        role: "color",
        path: [...token.path],
        input: {
          notation: toCSS(color),
          color,
        },
      });
    }
  }

  return {
    colors,
    errors,
    unsupported,
    skippedNonColorTokens,
    aborted: false,
  };
}
