import { MAX_PALETTE_COLORS } from "../../domain/palette/palette";

export interface ExportNameInput {
  /** Local row identity, used for correspondence only. */
  readonly colorId: string;

  /**
   * One-based position in the complete applied palette.
   * Must be assigned before filtering or excluding entries.
   */
  readonly ordinal: number;

  readonly path?: readonly string[];

  /**
   * undefined means no explicit override.
   * An empty or otherwise invalid key is an error.
   */
  readonly exportKey?: string;
}

export type ExportNameBasis = "path" | "key" | "ordinal";

export interface PaletteExportName {
  readonly colorId: string;
  readonly ordinal: number;

  readonly path?: readonly string[];
  readonly exportKey?: string;

  readonly basis: ExportNameBasis;

  /** Base without the leading CSS custom-property "--". */
  readonly base: string;

  readonly properties: {
    readonly background: string;
    readonly text: string;

    readonly backgroundHover: string;
    readonly textHover: string;

    readonly backgroundActive: string;
    readonly textActive: string;
  };
}

export type ExportNameDiagnosticCode =
  | "too-many-entries"
  | "invalid-entry"
  | "duplicate-color-id"
  | "duplicate-ordinal"
  | "invalid-export-key"
  | "duplicate-export-key"
  | "duplicate-path"
  | "name-collision"
  | "digest-unavailable"
  | "digest-failed";

export interface ExportNameDiagnostic {
  readonly code: ExportNameDiagnosticCode;

  /**
   * Affected local identities.
   * Empty for a whole-operation failure.
   */
  readonly colorIds: readonly string[];
}

export type ExportNamesReport =
  | {
      readonly status: "ready";
      readonly namingVersion: "path-v1";

      readonly names: readonly PaletteExportName[];
      readonly errors: readonly [];
    }
  | {
      readonly status: "error";
      readonly namingVersion: "path-v1";

      readonly names: readonly [];
      readonly errors: readonly ExportNameDiagnostic[];
    };

/**
 * Explicit dependency for testing failures and collisions.
 *
 * Production callers normally omit this dependency.
 * An implementation must return the complete 32-byte SHA-256 digest.
 * No alternate hashing algorithm is selected automatically.
 */
export interface ExportNameDependencies {
  readonly sha256: (bytes: Uint8Array) => Promise<Uint8Array>;
}

interface PreparedEntry {
  readonly colorId: string;
  readonly ordinal: number;

  readonly path?: readonly string[];
  readonly exportKey?: string;

  readonly basis: ExportNameBasis;
  readonly readable: string;

  /** null for ordinal names. */
  readonly canonical: string | null;
}

function failure(errors: readonly ExportNameDiagnostic[]): ExportNamesReport {
  return {
    status: "error",
    namingVersion: "path-v1",
    names: [],
    errors,
  };
}

function diagnostic(
  code: ExportNameDiagnosticCode,
  colorIds: readonly string[],
): ExportNameDiagnostic {
  return {
    code,
    colorIds: [...colorIds],
  };
}

function validPath(value: readonly string[]): boolean {
  if (!Array.isArray(value)) return false;

  for (let index = 0; index < value.length; index += 1) {
    if (typeof value[index] !== "string") return false;
  }

  return true;
}

function validKey(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value);
}

/**
 * Readability only; never used as source identity.
 * No transliteration or Unicode normalization.
 */
function readablePart(value: string): string {
  const readable = value
    .replace(/[A-Z]/g, (character) => character.toLowerCase())
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");

  return readable || "token";
}

function addIdentity(
  groups: Map<string, string[]>,
  key: string,
  colorId: string,
): void {
  const group = groups.get(key);

  if (group) {
    group.push(colorId);
  } else {
    groups.set(key, [colorId]);
  }
}

function duplicateDiagnostics(
  groups: ReadonlyMap<string, readonly string[]>,
  code: ExportNameDiagnosticCode,
): ExportNameDiagnostic[] {
  const errors: ExportNameDiagnostic[] = [];

  for (const colorIds of groups.values()) {
    if (colorIds.length > 1) {
      errors.push(diagnostic(code, colorIds));
    }
  }

  return errors;
}

function properties(base: string): PaletteExportName["properties"] {
  return {
    background: `--${base}-background`,
    text: `--${base}-text`,

    backgroundHover: `--${base}-background-hover`,
    textHover: `--${base}-text-hover`,

    backgroundActive: `--${base}-background-active`,
    textActive: `--${base}-text-active`,
  };
}

function defaultDependencies(): ExportNameDependencies | null {
  const subtle = globalThis.crypto?.subtle;

  if (!subtle) return null;

  return {
    sha256: async (bytes) => {
      /*
       * Supply an independently owned ArrayBuffer.
       * Do not rely on a caller's mutable buffer.
       */
      const buffer = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(buffer).set(bytes);

      const digest = await subtle.digest("SHA-256", buffer);

      return new Uint8Array(digest);
    },
  };
}

function shortDigest(bytes: Uint8Array): string {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength !== 32) {
    throw new Error("invalid-sha256-result");
  }

  return Array.from(bytes.subarray(0, 6))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Build stable export names for selected palette entries.
 *
 * The caller supplies selected rows with original full-palette
 * ordinals. This module does not decide reference inclusion,
 * result availability or partial-export policy.
 *
 * Validation and input copying finish before the first await.
 * No partial name list is returned on failure.
 *
 * Empty input produces an empty ready mapping; the artifact
 * exporter must separately decide whether empty export is useful.
 */
export async function createPaletteExportNames(
  input: readonly ExportNameInput[],
  dependencies?: ExportNameDependencies,
): Promise<ExportNamesReport> {
  if (input.length > MAX_PALETTE_COLORS) {
    return failure([diagnostic("too-many-entries", [])]);
  }

  const errors: ExportNameDiagnostic[] = [];
  const prepared: PreparedEntry[] = [];

  const ids = new Map<string, string[]>();
  const ordinals = new Map<string, string[]>();
  const keys = new Map<string, string[]>();
  const paths = new Map<string, string[]>();

  for (const entry of input) {
    if (
      typeof entry.colorId !== "string" ||
      entry.colorId.trim() === "" ||
      entry.colorId.length > 100 ||
      !Number.isSafeInteger(entry.ordinal) ||
      entry.ordinal < 1 ||
      entry.ordinal > MAX_PALETTE_COLORS ||
      (entry.path !== undefined && !validPath(entry.path))
    ) {
      errors.push(
        diagnostic(
          "invalid-entry",
          typeof entry.colorId === "string" ? [entry.colorId] : [],
        ),
      );

      continue;
    }

    addIdentity(ids, entry.colorId, entry.colorId);
    addIdentity(ordinals, String(entry.ordinal), entry.colorId);

    const path = entry.path === undefined ? undefined : [...entry.path];

    if (entry.exportKey !== undefined) {
      if (typeof entry.exportKey !== "string" || !validKey(entry.exportKey)) {
        errors.push(diagnostic("invalid-export-key", [entry.colorId]));

        continue;
      }

      addIdentity(keys, entry.exportKey, entry.colorId);

      prepared.push({
        colorId: entry.colorId,
        ordinal: entry.ordinal,

        ...(path === undefined ? {} : { path }),
        exportKey: entry.exportKey,

        basis: "key",
        readable: readablePart(entry.exportKey),

        canonical: JSON.stringify(["key-v1", entry.exportKey]),
      });

      continue;
    }

    if (path !== undefined) {
      const canonical = JSON.stringify(["path-v1", path]);

      /*
       * Only paths that remain naming bases participate here.
       * An explicit key overrides a repeated path for this row.
       */
      addIdentity(paths, canonical, entry.colorId);

      prepared.push({
        colorId: entry.colorId,
        ordinal: entry.ordinal,
        path,

        basis: "path",
        readable: readablePart(path.join("-")),
        canonical,
      });

      continue;
    }

    prepared.push({
      colorId: entry.colorId,
      ordinal: entry.ordinal,

      basis: "ordinal",
      readable: "",
      canonical: null,
    });
  }

  errors.push(
    ...duplicateDiagnostics(ids, "duplicate-color-id"),
    ...duplicateDiagnostics(ordinals, "duplicate-ordinal"),
    ...duplicateDiagnostics(keys, "duplicate-export-key"),
    ...duplicateDiagnostics(paths, "duplicate-path"),
  );

  if (errors.length > 0) {
    return failure(errors);
  }

  const needsDigest = prepared.some((entry) => entry.canonical !== null);

  const digestDependencies =
    dependencies ?? (needsDigest ? defaultDependencies() : null);

  if (needsDigest && !digestDependencies) {
    return failure([diagnostic("digest-unavailable", [])]);
  }

  const encoder = new TextEncoder();

  const names: PaletteExportName[] = [];

  const finalProperties = new Map<string, string[]>();

  for (const entry of prepared) {
    let base: string;

    if (entry.basis === "ordinal") {
      base = `tcl-n-${String(entry.ordinal).padStart(4, "0")}`;
    } else {
      let digest: string;

      try {
        const bytes = encoder.encode(entry.canonical!);

        digest = shortDigest(await digestDependencies!.sha256(bytes));
      } catch {
        return failure([diagnostic("digest-failed", [entry.colorId])]);
      }

      const namespace = entry.basis === "path" ? "p" : "k";

      base = `tcl-${namespace}-${entry.readable}-${digest}`;
    }

    const generatedProperties = properties(base);

    for (const property of Object.values(generatedProperties)) {
      addIdentity(finalProperties, property, entry.colorId);
    }

    names.push({
      colorId: entry.colorId,
      ordinal: entry.ordinal,

      ...(entry.path === undefined ? {} : { path: [...entry.path] }),

      ...(entry.exportKey === undefined ? {} : { exportKey: entry.exportKey }),

      basis: entry.basis,
      base,
      properties: generatedProperties,
    });
  }

  const collisions = duplicateDiagnostics(finalProperties, "name-collision");

  if (collisions.length > 0) {
    /*
     * Report affected identities once, even if several state
     * property names collide for the same pair of rows.
     */
    const affected = new Set<string>();

    for (const collision of collisions) {
      for (const colorId of collision.colorIds) {
        affected.add(colorId);
      }
    }

    return failure([diagnostic("name-collision", [...affected])]);
  }

  return {
    status: "ready",
    namingVersion: "path-v1",
    names,
    errors: [],
  };
}
