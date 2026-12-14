import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import {
  parseProjectJSON,
  serializeProjectJSON,
} from "../project/project-format";

export const SHARE_ENCODING_VERSION = 1;

/**
 * Application limits, not universal browser guarantees.
 */
export const MAX_SHARE_URL_LENGTH = 16_000;
export const MAX_SHARE_PAYLOAD_LENGTH = 15_000;

const HASH_PREFIX = "#tcl=";

export type ShareLinkErrorCode =
  | "too-long"
  | "invalid-url"
  | "unsupported-protocol"
  | "unsupported-encoding"
  | "invalid-payload"
  | "invalid-project";

export class ShareLinkError extends Error {
  constructor(
    public readonly code: ShareLinkErrorCode,

    /**
     * Diagnostic information only.
     * UI localization must use code, not this underlying error.
     */
    options?: ErrorOptions,
  ) {
    super(code, options);
    this.name = "ShareLinkError";
  }
}

function bytesToBase64URL(bytes: Uint8Array): string {
  /*
   * Avoid spreading an entire buffer into a function call.
   * Unicode is encoded to bytes before btoa().
   */
  let binary = "";

  for (let index = 0; index < bytes.length; index++) {
    binary += String.fromCharCode(bytes[index]);
  }

  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "");
}

function base64URLToBytes(payload: string): Uint8Array {
  if (
    payload === "" ||
    !/^[A-Za-z0-9_-]+$/u.test(payload) ||
    payload.length % 4 === 1
  ) {
    throw new ShareLinkError("invalid-payload");
  }

  const base64 = payload.replaceAll("-", "+").replaceAll("_", "/");

  const padded = base64.padEnd(
    base64.length + ((4 - (base64.length % 4)) % 4),
    "=",
  );

  let binary: string;

  try {
    binary = atob(padded);
  } catch (error) {
    throw new ShareLinkError("invalid-payload", {
      cause: error,
    });
  }

  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));

  /*
   * Reject noncanonical encodings, including unused
   * trailing bits that some Base64 decoders tolerate.
   */
  if (bytesToBase64URL(bytes) !== payload) {
    throw new ShareLinkError("invalid-payload");
  }

  return bytes;
}

/**
 * Creates only the fragment.
 *
 * The project serializer validates and allowlists the configuration.
 * No theme, locale or computed results are added.
 */
export function encodeExperimentFragment(
  configuration: ExperimentConfiguration,
): string {
  const json = serializeProjectJSON(configuration, false);
  const bytes = new TextEncoder().encode(json);
  const payload = bytesToBase64URL(bytes);

  if (payload.length > MAX_SHARE_PAYLOAD_LENGTH) {
    throw new ShareLinkError("too-long");
  }

  return `${HASH_PREFIX}${SHARE_ENCODING_VERSION}.` + payload;
}

/**
 * Returns null for an empty or unrelated fragment.
 *
 * Throws for an invalid fragment that explicitly targets
 * this application's sharing format.
 *
 * Does not modify application state or browser history.
 */
export function decodeExperimentFragment(
  hash: string,
): ExperimentConfiguration | null {
  if (!hash.startsWith(HASH_PREFIX)) {
    return null;
  }

  /*
   * Bound the input before decoding or JSON parsing.
   */
  if (hash.length > HASH_PREFIX.length + 16 + MAX_SHARE_PAYLOAD_LENGTH) {
    throw new ShareLinkError("too-long");
  }

  const body = hash.slice(HASH_PREFIX.length);
  const separator = body.indexOf(".");

  if (separator === -1) {
    throw new ShareLinkError("invalid-payload");
  }

  const version = body.slice(0, separator);
  const payload = body.slice(separator + 1);

  if (version !== String(SHARE_ENCODING_VERSION)) {
    throw new ShareLinkError("unsupported-encoding");
  }

  if (payload.length > MAX_SHARE_PAYLOAD_LENGTH) {
    throw new ShareLinkError("too-long");
  }

  const bytes = base64URLToBytes(payload);

  let json: string;

  try {
    json = new TextDecoder("utf-8", {
      fatal: true,
    }).decode(bytes);
  } catch (error) {
    throw new ShareLinkError("invalid-payload", {
      cause: error,
    });
  }

  try {
    return parseProjectJSON(json);
  } catch (error) {
    throw new ShareLinkError("invalid-project", {
      cause: error,
    });
  }
}

/**
 * Builds a link for the supplied application address.
 *
 * The caller provides its own application URL.
 * Never accept this base address silently from an imported project.
 */
export function createExperimentLink(
  configuration: ExperimentConfiguration,
  applicationURL: string,
): string {
  let url: URL;

  try {
    url = new URL(applicationURL);
  } catch (error) {
    throw new ShareLinkError("invalid-url", {
      cause: error,
    });
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ShareLinkError("unsupported-protocol");
  }

  if (url.username !== "" || url.password !== "") {
    throw new ShareLinkError("invalid-url");
  }

  /*
   * Preserve the deployment path, including GitHub Pages subpaths.
   *
   * Existing query parameters are deliberately not copied:
   * they may contain unrelated tracking or private data.
   */
  url.search = "";
  url.hash = encodeExperimentFragment(configuration);

  const result = url.href;

  if (result.length > MAX_SHARE_URL_LENGTH) {
    throw new ShareLinkError("too-long");
  }

  return result;
}
