import { describe, expect, it } from "vitest";

import { opaque } from "../colors/srgb";

import {
  copyConfiguration,
  copyVariant,
  createExperiment,
  defaultBackdrop,
} from "./configuration";

describe("experiment configuration", () => {
  const content = {
    label: "Продукты",
    text: "Текстовый образец.",
  };

  it("uses the two-layer configuration version", () => {
    const configuration = createExperiment(content, defaultBackdrop(false));

    expect(configuration.version).toBe(2);

    expect(configuration.scene.backdrop.channels).toEqual([1, 1, 1]);

    expect("surrounding" in configuration.scene).toBe(false);
  });

  it("copies the supplied backdrop", () => {
    const backdrop = opaque([0.2, 0.3, 0.4]);

    const configuration = createExperiment(content, backdrop);

    expect(configuration.scene.backdrop).toEqual(backdrop);
    expect(configuration.scene.backdrop).not.toBe(backdrop);
  });

  it("creates independent configurations", () => {
    const first = createExperiment(content, defaultBackdrop(false));

    const second = createExperiment(content, defaultBackdrop(false));

    expect(first).toEqual(second);
    expect(first.scene).not.toBe(second.scene);
    expect(first.current.model).not.toBe(second.current.model);
  });

  it("keeps independent geometry for every kind", () => {
    const configuration = createExperiment(content, defaultBackdrop(false));

    const geometry = configuration.presentation.geometry;

    expect(geometry.block).not.toBe(geometry.button);
    expect(geometry.tag).not.toBe(geometry.button);

    expect(geometry.block.width).toBe("fill");
    expect(geometry.button.width).toBe("content");
  });

  it("does not retain the caller's content object", () => {
    const input = { ...content };

    const configuration = createExperiment(input, defaultBackdrop(false));

    input.label = "Changed";

    expect(configuration.presentation.content.label).toBe("Продукты");
  });

  it("copies the complete configuration", () => {
    const source = createExperiment(content, defaultBackdrop(false));

    const copy = copyConfiguration(source);

    expect(copy).toEqual(source);

    expect(copy.presentation.geometry.button.padding).not.toBe(
      source.presentation.geometry.button.padding,
    );
  });

  it("copies model and paints as one variant", () => {
    const configuration = createExperiment(content, defaultBackdrop(false));

    const snapshot = copyVariant(configuration.current);

    expect(snapshot).toEqual(configuration.current);

    expect(snapshot.model.weights).not.toBe(
      configuration.current.model.weights,
    );

    expect(snapshot.paints.light.channels).not.toBe(
      configuration.current.paints.light.channels,
    );
  });

  it("rejects an unsupported internal version", () => {
    const configuration = createExperiment(content, defaultBackdrop(false));

    expect(() =>
      copyConfiguration({
        ...configuration,
        version: 1 as 2,
      }),
    ).toThrow("unsupported-configuration-version");
  });
});
