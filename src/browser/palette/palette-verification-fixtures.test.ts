import { describe, expect, it } from "vitest";

import { evaluateWeightedReference } from "../../domain/experiment/evaluate";

import { resolveScene } from "../../domain/scene/scene";

import { sceneForPaletteColor } from "../../domain/palette/palette-snapshot";

import { paletteVerificationFixtures } from "./palette-verification-fixtures";

describe("palette verification fixtures", () => {
  it("provides deterministic independent snapshots", () => {
    const first = paletteVerificationFixtures();
    const second = paletteVerificationFixtures();

    expect(first).toEqual(second);

    expect(first[0].snapshot).not.toBe(second[0].snapshot);

    expect(first[0].snapshot.colors[0].input.color.channels).not.toBe(
      second[0].snapshot.colors[0].input.color.channels,
    );
  });

  it("uses unique fixture and color identities", () => {
    const fixtures = paletteVerificationFixtures();

    expect(new Set(fixtures.map((fixture) => fixture.id)).size).toBe(
      fixtures.length,
    );

    for (const fixture of fixtures) {
      const ids = fixture.snapshot.colors.map((color) => color.id);

      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("includes a second batch with transparent and fractional inputs", () => {
    for (const fixture of paletteVerificationFixtures()) {
      const colors = fixture.snapshot.colors;

      expect(colors).toHaveLength(15);

      expect(colors[12].id).toBe("transparent");
      expect(colors[12].input.color.alpha).toBe(0);

      expect(colors[13].id).toBe("half-black");
      expect(colors[13].input.color.alpha).toBe(0.5);

      expect(colors[14].id).toBe("fractional-alpha");
      expect(colors[14].input.color.alpha).toBe(0.37);
    }
  });

  it("keeps fractional coordinates without HEX quantization", () => {
    for (const fixture of paletteVerificationFixtures()) {
      const precise = fixture.snapshot.colors.find(
        (color) => color.id === "precise",
      );

      expect(precise?.input.color.channels).toEqual([
        0.123456789, 0.456789123, 0.876543219,
      ]);
    }
  });

  it("covers both text policies", () => {
    const policies = new Set(
      paletteVerificationFixtures().map(
        (fixture) => fixture.snapshot.configuration.textPolicy,
      ),
    );

    expect(policies).toEqual(new Set(["preserve-default", "recalculate"]));
  });

  it("matches analytical backgrounds in the JS scene reference", () => {
    for (const fixture of paletteVerificationFixtures()) {
      for (const expected of fixture.expectations) {
        const scene = sceneForPaletteColor(fixture.snapshot, expected.colorId);

        const resolved = resolveScene(scene);

        expect(resolved.states[expected.state].composite).toEqual(
          expected.background,
        );
      }
    }
  });

  it("matches analytical weighted expectations in JS", () => {
    for (const fixture of paletteVerificationFixtures()) {
      const configuration = fixture.snapshot.configuration;

      for (const expected of fixture.expectations) {
        if (expected.column === "native") continue;

        const variant =
          expected.column === "current"
            ? configuration.current
            : configuration.pinned;

        if (!variant) {
          throw new Error("Missing fixture variant");
        }

        const reference = evaluateWeightedReference({
          scene: sceneForPaletteColor(fixture.snapshot, expected.colorId),

          textPolicy: configuration.textPolicy,

          model: variant.model,
          paints: variant.paints,
        });

        const result = reference.states[expected.state];

        if (expected.foreground !== undefined) {
          expect(result.foreground).toEqual(expected.foreground);
        }

        if (expected.branch !== undefined) {
          expect(result.branch).toBe(expected.branch);
        }

        if (expected.selectionState !== undefined) {
          expect(result.selectionState).toBe(expected.selectionState);
        }
      }
    }
  });

  it("does not define a JS imitation of native text selection", () => {
    for (const fixture of paletteVerificationFixtures()) {
      for (const expected of fixture.expectations) {
        if (expected.column !== "native") continue;

        expect(expected.foreground).toBeUndefined();
        expect(expected.branch).toBeUndefined();
        expect(expected.selectionState).toBeUndefined();
      }
    }
  });

  it("uses valid expectation identities", () => {
    for (const fixture of paletteVerificationFixtures()) {
      const colorIds = new Set(
        fixture.snapshot.colors.map((color) => color.id),
      );

      for (const expected of fixture.expectations) {
        expect(colorIds.has(expected.colorId)).toBe(true);

        if (expected.column === "pinned") {
          expect(fixture.snapshot.configuration.pinned).not.toBeNull();
        }
      }
    }
  });
});
