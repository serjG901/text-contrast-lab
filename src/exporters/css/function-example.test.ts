import { describe, expect, it } from "vitest";

import { opaque, srgb } from "../../domain/colors/srgb";

import { createExperiment } from "../../domain/experiment/configuration";

import { exportColorFunctions } from "./export-color-functions";

describe("CSS function usage example", () => {
  it("uses the supplied scene rather than fixed demonstration arguments", () => {
    const initial = createExperiment(
      {
        label: "Sample",
        text: "Sample text",
      },
      opaque([0.2, 0.3, 0.4]),
    );

    const configuration = {
      ...initial,

      scene: {
        ...initial.scene,

        background: {
          notation: "precise transparent source",
          color: srgb([0.123456789, 0.25, 0.75], 0.37),
        },
      },
    };

    const artifact = exportColorFunctions(configuration, "native");

    expect(artifact.exampleCSS).toContain(
      "--example-base: color(srgb 0.123456789 0.25 0.75 / 1);",
    );

    expect(artifact.exampleCSS).toContain("--example-alpha: 0.37;");

    expect(artifact.exampleCSS).toContain(
      "--example-backdrop: color(srgb 0.2 0.3 0.4 / 1);",
    );
  });

  it("omits automatic interaction examples for a tag", () => {
    const initial = createExperiment(
      {
        label: "Sample",
        text: "Sample text",
      },
      opaque([1, 1, 1]),
    );

    const artifact = exportColorFunctions(
      {
        ...initial,

        presentation: {
          ...initial.presentation,
          kind: "tag",
        },
      },
      "current",
    );

    expect(artifact.exampleCSS).not.toContain(".example-component:hover");

    expect(artifact.exampleCSS).not.toContain(".example-component:active");
  });

  it("preserves source coordinates at zero alpha", () => {
    const initial = createExperiment(
      {
        label: "Sample",
        text: "Sample text",
      },
      opaque([1, 1, 1]),
    );

    const artifact = exportColorFunctions(
      {
        ...initial,

        scene: {
          ...initial.scene,

          background: {
            notation: "transparent",
            color: srgb([0.2, 0.4, 0.6], 0),
          },
        },
      },
      "current",
    );

    expect(artifact.exampleCSS).toContain(
      "--example-base: color(srgb 0.2 0.4 0.6 / 1);",
    );

    expect(artifact.exampleCSS).toContain("--example-alpha: 0;");
  });
});
