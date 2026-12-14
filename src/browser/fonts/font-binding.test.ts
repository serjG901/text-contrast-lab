import { describe, expect, it } from "vitest";

import type { FontChoice } from "../../domain/typography/typography";

import { resolveFontFamily } from "./font-binding";

function localChoice(): FontChoice {
  return {
    kind: "local",
    fallback: "sans-serif",

    description: {
      fileName: "Example.woff2",
      fileSize: 12345,
      style: "normal",
      weight: 400,
    },
  };
}

describe("font presentation binding", () => {
  it("uses a generic family directly", () => {
    expect(
      resolveFontFamily({
        kind: "generic",
        family: "system-ui",
      }),
    ).toEqual({
      cssFamily: "system-ui",
      status: "requested",
    });
  });

  it("quotes a named family", () => {
    expect(
      resolveFontFamily({
        kind: "named",
        name: 'Example "Display"',
        fallback: "serif",
      }).cssFamily,
    ).toBe('"Example \\"Display\\"", serif');
  });

  it("uses fallback when a local resource is missing", () => {
    expect(resolveFontFamily(localChoice())).toEqual({
      cssFamily: "sans-serif",
      status: "resource-missing",
    });
  });

  it("uses a separately supplied local resource", () => {
    expect(
      resolveFontFamily(localChoice(), {
        kind: "local",
        family: "tcl-local-font-12",
      }),
    ).toEqual({
      cssFamily: '"tcl-local-font-12", sans-serif',
      status: "resource-connected",
    });
  });

  it("does not apply a local binding to a named font", () => {
    expect(
      resolveFontFamily(
        {
          kind: "named",
          name: "Example Sans",
          fallback: "sans-serif",
        },
        {
          kind: "local",
          family: "tcl-local-font-12",
        },
      ).cssFamily,
    ).toBe('"Example Sans", sans-serif');
  });

  it("rejects arbitrary CSS in the runtime binding", () => {
    expect(() =>
      resolveFontFamily(localChoice(), {
        kind: "local",
        family: 'Example"; color: red',
      }),
    ).toThrow("invalid-font-binding");
  });

  it("does not modify the portable description", () => {
    const choice = localChoice();
    const before = structuredClone(choice);

    resolveFontFamily(choice, {
      kind: "local",
      family: "tcl-local-font-12",
    });

    expect(choice).toEqual(before);
    expect("family" in choice).toBe(false);
  });
});

describe("Google Fonts presentation binding", () => {
  const choice = {
    kind: "google" as const,
    fallback: "sans-serif" as const,

    description: {
      family: "Open Sans",
      requestedWeight: 400,
    },
  };

  it("uses fallback before explicit loading", () => {
    expect(resolveFontFamily(choice)).toEqual({
      cssFamily: "sans-serif",
      status: "resource-missing",
    });
  });

  it("connects the matching loaded request", () => {
    expect(
      resolveFontFamily(choice, {
        kind: "google",
        family: "Open Sans",
        requestedWeight: 400,
      }),
    ).toEqual({
      cssFamily: '"Open Sans", sans-serif',
      status: "resource-connected",
    });
  });

  it("does not reuse another family's binding", () => {
    expect(
      resolveFontFamily(choice, {
        kind: "google",
        family: "Roboto",
        requestedWeight: 400,
      }).status,
    ).toBe("resource-missing");
  });

  it("does not claim another weight is connected", () => {
    expect(
      resolveFontFamily(choice, {
        kind: "google",
        family: "Open Sans",
        requestedWeight: 700,
      }).status,
    ).toBe("resource-missing");
  });

  it("does not apply a local binding to Google Fonts", () => {
    expect(
      resolveFontFamily(choice, {
        kind: "local",
        family: "tcl-local-font-1",
      }).status,
    ).toBe("resource-missing");
  });
});
