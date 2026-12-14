import { describe, expect, it } from "vitest";

import { opaque, srgb } from "../../domain/colors/srgb";

import {
  createExperiment,
  defaultBackdrop,
} from "../../domain/experiment/configuration";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import {
  MAX_SHARE_PAYLOAD_LENGTH,
  MAX_SHARE_URL_LENGTH,
  createExperimentLink,
  decodeExperimentFragment,
  encodeExperimentFragment,
} from "./share-link";

function configuration(): ExperimentConfiguration {
  return createExperiment(
    {
      label: "Продукты 🥕",
      text: "Текстовый образец. Ελληνικά. العربية.",
    },
    defaultBackdrop(false),
  );
}

function base64URL(bytes: Uint8Array): string {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/u, "");
}

function fragmentFromText(text: string): string {
  return "#tcl=1." + base64URL(new TextEncoder().encode(text));
}

describe("experiment fragment", () => {
  it("round-trips Unicode content", () => {
    const source = configuration();
    const fragment = encodeExperimentFragment(source);

    expect(decodeExperimentFragment(fragment)).toEqual(source);
  });

  it("preserves fractional colors and alpha", () => {
    const source = configuration();

    const modified: ExperimentConfiguration = {
      ...source,

      scene: {
        ...source.scene,

        backdrop: opaque([0.1234, 0.4567, 0.789]),

        background: {
          notation: "fractional source",
          color: srgb([0.123456789, 0.345678912, 0.567891234], 0.37),
        },
      },
    };

    expect(
      decodeExperimentFragment(encodeExperimentFragment(modified)),
    ).toEqual(modified);
  });

  it("does not introduce a system backdrop mode", () => {
    const source = configuration();

    const restored = decodeExperimentFragment(
      encodeExperimentFragment(source),
    )!;

    expect(restored.scene.backdrop.channels).toEqual([1, 1, 1]);
    expect("mode" in restored.scene.backdrop).toBe(false);
  });

  it("preserves the explicitly selected state", () => {
    const source = configuration();

    const modified: ExperimentConfiguration = {
      ...source,

      viewing: {
        state: "active",
        interactiveStates: true,
      },
    };

    const restored = decodeExperimentFragment(
      encodeExperimentFragment(modified),
    )!;

    expect(restored.viewing).toEqual(modified.viewing);
  });

  it("ignores unrelated fragments", () => {
    expect(decodeExperimentFragment("")).toBeNull();
    expect(decodeExperimentFragment("#documentation")).toBeNull();
  });

  it("rejects an unsupported encoding version", () => {
    expect(() => decodeExperimentFragment("#tcl=99.YQ")).toThrow(
      "unsupported-encoding",
    );
  });

  it.each(["#tcl=1.", "#tcl=1.%%%", "#tcl=1.A", "#tcl=1.YQ==", "#tcl=1"])(
    "rejects malformed encoding: %s",
    (hash) => {
      expect(() => decodeExperimentFragment(hash)).toThrow("invalid-payload");
    },
  );

  it("rejects invalid UTF-8", () => {
    const fragment = "#tcl=1." + base64URL(new Uint8Array([0xff]));

    expect(() => decodeExperimentFragment(fragment)).toThrow("invalid-payload");
  });

  it("rejects valid encoding containing invalid JSON", () => {
    expect(() => decodeExperimentFragment(fragmentFromText("{"))).toThrow(
      "invalid-project",
    );
  });

  it("rejects JSON that is not a project", () => {
    expect(() =>
      decodeExperimentFragment(fragmentFromText('{"theme":"dark"}')),
    ).toThrow("invalid-project");
  });

  it("checks payload length before decoding", () => {
    const fragment = "#tcl=1." + "A".repeat(MAX_SHARE_PAYLOAD_LENGTH + 1);

    expect(() => decodeExperimentFragment(fragment)).toThrow("too-long");
  });

  it("does not mutate the source configuration", () => {
    const source = configuration();
    const before = structuredClone(source);

    encodeExperimentFragment(source);

    expect(source).toEqual(before);
  });
});

describe("experiment URL", () => {
  it("preserves the GitHub Pages deployment path", () => {
    const link = createExperimentLink(
      configuration(),
      "https://serjg901.github.io/text-contrast-lab/",
    );

    const url = new URL(link);

    expect(url.origin).toBe("https://serjg901.github.io");
    expect(url.pathname).toBe("/text-contrast-lab/");

    expect(decodeExperimentFragment(url.hash)).toEqual(configuration());
  });

  it("replaces old fragments and removes query parameters", () => {
    const link = createExperimentLink(
      configuration(),
      "https://example.com/lab/?tracking=private#old",
    );

    const url = new URL(link);

    expect(url.search).toBe("");
    expect(url.hash.startsWith("#tcl=1.")).toBe(true);
  });

  it("supports the local development server", () => {
    const link = createExperimentLink(
      configuration(),
      "http://localhost:5173/",
    );

    expect(new URL(link).origin).toBe("http://localhost:5173");
  });

  it("rejects unsupported protocols", () => {
    expect(() =>
      createExperimentLink(configuration(), "file:///index.html"),
    ).toThrow("unsupported-protocol");
  });

  it("rejects credentials in the base address", () => {
    expect(() =>
      createExperimentLink(
        configuration(),
        "https://user:password@example.com/",
      ),
    ).toThrow("invalid-url");
  });

  it("rejects malformed base addresses", () => {
    expect(() => createExperimentLink(configuration(), "not a URL")).toThrow(
      "invalid-url",
    );
  });

  it("checks the complete URL length", () => {
    const longPath = "x".repeat(MAX_SHARE_URL_LENGTH);

    expect(() =>
      createExperimentLink(configuration(), `https://example.com/${longPath}`),
    ).toThrow("too-long");
  });
});
