import { describe, expect, it } from "vitest";

import { srgb } from "../../domain/colors/srgb";

import { defaultGeometry } from "../../domain/experiment/presentation";

import { defaultTypography } from "../../domain/typography/typography";

import { componentDeclarations } from "./component-style";

function values(
  declarations: ReturnType<typeof componentDeclarations>,
): Map<string, string> {
  return new Map(declarations.map(({ property, value }) => [property, value]));
}

describe("component style generation", () => {
  it("preserves four padding sides", () => {
    const initial = defaultGeometry("button");

    const result = values(
      componentDeclarations(
        "button",
        {
          ...initial,
          padding: {
            top: 4,
            right: 8,
            bottom: 12,
            left: 16,
          },
        },
        defaultTypography(),
      ),
    );

    expect(result.get("padding")).toBe("4px 8px 12px 16px");
  });

  it("does not define foreground or background color", () => {
    const result = values(
      componentDeclarations(
        "block",
        defaultGeometry("block"),
        defaultTypography(),
      ),
    );

    expect(result.has("color")).toBe(false);
    expect(result.has("background-color")).toBe(false);
  });

  it("does not remove the focus outline", () => {
    const result = values(
      componentDeclarations(
        "button",
        defaultGeometry("button"),
        defaultTypography(),
      ),
    );

    expect(result.has("outline")).toBe(false);
    expect(result.has("outline-width")).toBe(false);
  });

  it("quotes a named font instead of treating it as CSS", () => {
    const initial = defaultTypography();

    const result = values(
      componentDeclarations("tag", defaultGeometry("tag"), {
        ...initial,
        font: {
          kind: "named",
          name: 'Example "Display"',
          fallback: "sans-serif",
        },
      }),
    );

    expect(result.get("font-family")).toBe(
      '"Example \\"Display\\"", sans-serif',
    );
  });

  it("creates only an external shadow", () => {
    const initial = defaultGeometry("tag");

    const result = values(
      componentDeclarations(
        "tag",
        {
          ...initial,
          shadow: {
            enabled: true,
            offsetX: 2,
            offsetY: 4,
            blur: 8,
            spread: -1,
            color: srgb([0, 0, 0], 0.25),
          },
        },
        defaultTypography(),
      ),
    );

    expect(result.get("box-shadow")).toBe(
      "2px 4px 8px -1px color(srgb 0 0 0 / 0.25)",
    );

    expect(result.get("box-shadow")).not.toContain("inset");
  });

  it("explicitly removes a previously enabled shadow", () => {
    const result = values(
      componentDeclarations(
        "button",
        defaultGeometry("button"),
        defaultTypography(),
      ),
    );

    expect(result.get("box-shadow")).toBe("none");
  });

  it("uses the same typography for different sample kinds", () => {
    const typography = defaultTypography();

    const block = values(
      componentDeclarations("block", defaultGeometry("block"), typography),
    );

    const button = values(
      componentDeclarations("button", defaultGeometry("button"), typography),
    );

    for (const property of [
      "font-family",
      "font-size",
      "font-weight",
      "line-height",
    ]) {
      expect(block.get(property)).toBe(button.get(property));
    }
  });
});

describe("text alignment declarations", () => {
  it.each(["start", "center", "end"] as const)(
    "generates text-align: %s",
    (alignment) => {
      const result = values(
        componentDeclarations("block", defaultGeometry("block"), {
          ...defaultTypography(),
          alignment,
        }),
      );

      expect(result.get("text-align")).toBe(alignment);
    },
  );
});

describe("local font presentation", () => {
  it("uses fallback without a runtime resource", () => {
    const result = values(
      componentDeclarations("block", defaultGeometry("block"), {
        ...defaultTypography(),

        font: {
          kind: "local",
          fallback: "sans-serif",

          description: {
            fileName: "Example.woff2",
            fileSize: 12345,
            style: "normal",
            weight: 400,
          },
        },
      }),
    );

    expect(result.get("font-family")).toBe("sans-serif");
  });

  it("uses an explicit runtime resource for the preview", () => {
    const result = values(
      componentDeclarations(
        "block",
        defaultGeometry("block"),
        {
          ...defaultTypography(),

          font: {
            kind: "local",
            fallback: "sans-serif",

            description: {
              fileName: "Example.woff2",
              fileSize: 12345,
              style: "normal",
              weight: 400,
            },
          },
        },
        {
          kind: "local",
          family: "tcl-local-font-12",
        },
      ),
    );

    expect(result.get("font-family")).toBe('"tcl-local-font-12", sans-serif');
  });
});
