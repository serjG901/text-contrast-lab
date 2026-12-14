import { describe, expect, it, vi } from "vitest";

import {
  createExperiment,
  defaultBackdrop,
} from "../../domain/experiment/configuration";

import { ExperimentStore } from "./experiment-store";

function createStore(): ExperimentStore {
  return new ExperimentStore(
    createExperiment(
      {
        label: "Продукты",
        text: "Текстовый образец.",
      },
      defaultBackdrop(false),
    ),
  );
}

describe("experiment store", () => {
  it("starts with revision zero", () => {
    expect(createStore().getSnapshot().revision).toBe(0);
  });

  it("commits a valid replacement and notifies subscribers", () => {
    const store = createStore();
    const listener = vi.fn();

    store.subscribe(listener);

    const { configuration } = store.getSnapshot();

    store.replace({
      ...configuration,

      current: {
        ...configuration.current,

        model: {
          ...configuration.current.model,
          threshold: 0.55,
        },
      },
    });

    expect(store.getSnapshot().revision).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);

    expect(store.getSnapshot().configuration.current.model.threshold).toBe(
      0.55,
    );
  });

  it("does not commit an invalid replacement", () => {
    const store = createStore();
    const before = store.getSnapshot();
    const listener = vi.fn();

    store.subscribe(listener);

    expect(() =>
      store.replace({
        ...before.configuration,

        current: {
          ...before.configuration.current,

          model: {
            ...before.configuration.current.model,
            weights: [0, 0, 0],
          },
        },
      }),
    ).toThrow("zero-weights");

    expect(store.getSnapshot()).toEqual(before);
    expect(listener).not.toHaveBeenCalled();
  });

  it("pins a variant independently from the current model", () => {
    const store = createStore();

    store.pinCurrent();

    const snapshot = store.getSnapshot();

    store.replace({
      ...snapshot.configuration,

      current: {
        ...snapshot.configuration.current,

        model: {
          ...snapshot.configuration.current.model,
          threshold: 0.7,
        },
      },
    });

    const result = store.getSnapshot().configuration;

    expect(result.current.model.threshold).toBe(0.7);
    expect(result.pinned?.model.threshold).toBe(0.5);
  });

  it("restores pinned settings without removing the pin", () => {
    const store = createStore();

    store.pinCurrent();

    const snapshot = store.getSnapshot();

    store.replace({
      ...snapshot.configuration,

      current: {
        ...snapshot.configuration.current,

        model: {
          ...snapshot.configuration.current.model,
          threshold: 0.7,
        },
      },
    });

    expect(store.restorePinned()).toBe(true);

    const result = store.getSnapshot().configuration;

    expect(result.current.model.threshold).toBe(0.5);
    expect(result.pinned?.model.threshold).toBe(0.5);

    expect(result.current).not.toBe(result.pinned);
  });

  it("does not create a revision when restoring an absent pin", () => {
    const store = createStore();

    expect(store.restorePinned()).toBe(false);
    expect(store.getSnapshot().revision).toBe(0);
  });

  it("removes the pinned variant explicitly", () => {
    const store = createStore();

    store.pinCurrent();
    store.removePinned();

    expect(store.getSnapshot().configuration.pinned).toBeNull();
  });

  it("supports unsubscribe", () => {
    const store = createStore();
    const listener = vi.fn();

    const unsubscribe = store.subscribe(listener);
    unsubscribe();

    store.pinCurrent();

    expect(listener).not.toHaveBeenCalled();
  });

  it("returns independent snapshots", () => {
    const store = createStore();

    const first = store.getSnapshot();
    const second = store.getSnapshot();

    expect(first).toEqual(second);
    expect(first.configuration).not.toBe(second.configuration);

    expect(first.configuration.current.model.weights).not.toBe(
      second.configuration.current.model.weights,
    );
  });
});
