import { describe, expect, it } from "vitest";

import {
  createExperiment,
  defaultBackdrop,
} from "../../domain/experiment/configuration";

import {
  MAX_PROJECT_BYTES,
  PROJECT_FORMAT,
  PROJECT_VERSION,
  parseProjectJSON,
  readProject,
  serializeProjectJSON,
} from "./project-format";

function configuration() {
  return createExperiment(
    {
      label: "Продукты",
      text: "Текстовый образец. Aa 0123456789",
    },
    defaultBackdrop(false),
  );
}

function documentValue() {
  return JSON.parse(serializeProjectJSON(configuration(), false));
}

describe("experiment project format", () => {
  it("round-trips a configuration", () => {
    const input = configuration();

    expect(parseProjectJSON(serializeProjectJSON(input))).toEqual(input);
  });

  it("uses separate document and configuration versions", () => {
    const document = documentValue();

    expect(document.format).toBe(PROJECT_FORMAT);
    expect(document.version).toBe(PROJECT_VERSION);
    expect(document.experiment.version).toBe(2);
  });

  it("does not retain arbitrary properties", () => {
    const document = documentValue();

    document.theme = "dark";
    document.experiment.language = "ru";
    document.experiment.computedResults = [1, 2, 3];
    document.experiment.current.model.unexpected = true;

    const result = readProject(document);

    expect("language" in result).toBe(false);
    expect("computedResults" in result).toBe(false);
    expect("unexpected" in result.current.model).toBe(false);
  });

  it("preserves concrete backdrop coordinates", () => {
    const result = parseProjectJSON(serializeProjectJSON(configuration()));

    expect(result.scene.backdrop.channels).toEqual([1, 1, 1]);
    expect("mode" in result.scene.backdrop).toBe(false);
  });

  it("rejects invalid JSON", () => {
    expect(() => parseProjectJSON("{")).toThrow("invalid-json");
  });

  it("rejects an unsupported document version", () => {
    const document = documentValue();
    document.version = 99;

    expect(() => readProject(document)).toThrow("unsupported-version");
  });

  it("rejects invalid model parameters", () => {
    const document = documentValue();

    document.experiment.current.model.weights = [0, 0, 0];

    expect(() => readProject(document)).toThrow("invalid-document");
  });

  it("rejects transparent foreground paints", () => {
    const document = documentValue();

    document.experiment.current.paints.light.alpha = 0.5;

    expect(() => readProject(document)).toThrow("invalid-document");
  });

  it("rejects an invalid component kind", () => {
    const document = documentValue();

    document.experiment.presentation.kind = "unknown";

    expect(() => readProject(document)).toThrow("invalid-document");
  });

  it("rejects an oversized short label", () => {
    const document = documentValue();

    document.experiment.presentation.content.label = "x".repeat(33);

    expect(() => readProject(document)).toThrow("text-too-long");
  });

  it("counts graphemes rather than UTF-16 units", () => {
    const document = documentValue();

    /*
     * Each visible character consists of a base and
     * a combining accent.
     */
    document.experiment.presentation.content.label = "e\u0301".repeat(32);

    expect(() => readProject(document)).not.toThrow();
  });

  it("rejects oversized JSON before parsing", () => {
    expect(() => parseProjectJSON(" ".repeat(MAX_PROJECT_BYTES + 1))).toThrow(
      "too-large",
    );
  });

  it("rejects excessive nesting", () => {
    let nested: unknown = null;

    for (let index = 0; index < 30; index++) {
      nested = { child: nested };
    }

    expect(() => readProject(nested)).toThrow("too-complex");
  });

  it("does not mutate input data", () => {
    const document = documentValue();
    const before = structuredClone(document);

    readProject(document);

    expect(document).toEqual(before);
  });
});

describe("portable text alignment", () => {
  it("preserves alignment during a round trip", () => {
    const input = configuration();

    const modified = {
      ...input,

      presentation: {
        ...input.presentation,

        typography: {
          ...input.presentation.typography,
          alignment: "center" as const,
        },
      },
    };

    expect(
      parseProjectJSON(serializeProjectJSON(modified)).presentation.typography
        .alignment,
    ).toBe("center");
  });

  it("reads older documents as start-aligned", () => {
    const document = documentValue();

    delete document.experiment.presentation.typography.alignment;

    expect(readProject(document).presentation.typography.alignment).toBe(
      "start",
    );
  });

  it("rejects an invalid explicit alignment", () => {
    const document = documentValue();

    document.experiment.presentation.typography.alignment = "unexpected";

    expect(() => readProject(document)).toThrow("invalid-document");
  });
});

describe("local font project data", () => {
  it("round-trips metadata without a file or runtime family", () => {
    const initial = configuration();

    const source = {
      ...initial,

      presentation: {
        ...initial.presentation,

        typography: {
          ...initial.presentation.typography,

          font: {
            kind: "local" as const,
            fallback: "sans-serif" as const,

            description: {
              fileName: "Example.woff2",
              fileSize: 12345,
              style: "normal" as const,
              weight: [100, 900] as const,
            },
          },
        },
      },
    };

    const json = serializeProjectJSON(source);
    const restored = parseProjectJSON(json);

    expect(restored).toEqual(source);

    expect(json).not.toContain("tcl-local-font-");
    expect(json).not.toContain("blob:");
  });

  it("does not retain injected runtime font properties", () => {
    const document = documentValue();

    document.experiment.presentation.typography.font = {
      kind: "local",
      fallback: "sans-serif",

      runtimeFamily: "tcl-local-font-999",
      url: "https://example.com/font.woff2",

      description: {
        fileName: "Example.woff2",
        fileSize: 100,
        style: "normal",
        weight: 400,
      },
    };

    const restored = readProject(document);
    const font = restored.presentation.typography.font;

    expect(font.kind).toBe("local");
    expect("runtimeFamily" in font).toBe(false);
    expect("url" in font).toBe(false);
  });

  it("rejects malformed resource metadata", () => {
    const document = documentValue();

    document.experiment.presentation.typography.font = {
      kind: "local",
      fallback: "sans-serif",

      description: {
        fileName: "Example.woff2",
        fileSize: -1,
        style: "normal",
        weight: 400,
      },
    };

    expect(() => readProject(document)).toThrow("invalid-document");
  });
});

describe("Google Fonts project data", () => {
  it("round-trips a request without loading state", () => {
    const initial = configuration();

    const source = {
      ...initial,

      presentation: {
        ...initial.presentation,

        typography: {
          ...initial.presentation.typography,

          font: {
            kind: "google" as const,
            fallback: "sans-serif" as const,

            description: {
              family: "Open Sans",
              requestedWeight: 400,
            },
          },
        },
      },
    };

    expect(parseProjectJSON(serializeProjectJSON(source))).toEqual(source);
  });

  it("discards injected network and consent properties", () => {
    const document = documentValue();

    document.experiment.presentation.typography.font = {
      kind: "google",
      fallback: "sans-serif",

      loaded: true,
      consent: true,
      stylesheetURL: "https://example.com/arbitrary.css",

      description: {
        family: "Roboto",
        requestedWeight: 400,
      },
    };

    const restored = readProject(document);
    const font = restored.presentation.typography.font;

    expect(font.kind).toBe("google");

    expect("loaded" in font).toBe(false);
    expect("consent" in font).toBe(false);
    expect("stylesheetURL" in font).toBe(false);
  });

  it("rejects invalid imported family names", () => {
    const document = documentValue();

    document.experiment.presentation.typography.font = {
      kind: "google",
      fallback: "sans-serif",

      description: {
        family: "Roboto; color: red",
        requestedWeight: 400,
      },
    };

    expect(() => readProject(document)).toThrow("invalid-document");
  });
});
