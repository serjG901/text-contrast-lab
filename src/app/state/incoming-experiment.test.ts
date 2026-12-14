import { describe, expect, it } from "vitest";

import {
  createExperiment,
  defaultBackdrop,
} from "../../domain/experiment/configuration";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import { IncomingExperiment } from "./incoming-experiment";

function configuration(label: string): ExperimentConfiguration {
  return createExperiment(
    {
      label,
      text: `${label}: sample text`,
    },
    defaultBackdrop(false),
  );
}

describe("incoming experiment", () => {
  it("starts without an incoming session", () => {
    expect(new IncomingExperiment().getSnapshot()).toEqual({
      status: "idle",
    });
  });

  it("offers an independent proposal", () => {
    const session = new IncomingExperiment();
    const input = configuration("Incoming");

    session.offer(input, "link");

    const snapshot = session.getSnapshot();

    expect(snapshot.status).toBe("pending");

    if (snapshot.status !== "pending") {
      throw new Error("Expected a pending experiment");
    }

    expect(snapshot.source).toBe("link");
    expect(snapshot.configuration).toEqual(input);
    expect(snapshot.configuration).not.toBe(input);

    expect(snapshot.configuration.current.model.weights).not.toBe(
      input.current.model.weights,
    );
  });

  it("dismisses without creating a return snapshot", () => {
    const session = new IncomingExperiment();

    session.offer(configuration("Incoming"), "file");
    session.dismiss();

    expect(session.getSnapshot()).toEqual({
      status: "idle",
    });

    expect(() => session.returnToPrevious()).toThrow("no-previous-experiment");
  });

  it("returns the incoming configuration on acceptance", () => {
    const session = new IncomingExperiment();

    const previous = configuration("Previous");
    const incoming = configuration("Incoming");

    session.offer(incoming, "link");

    const accepted = session.accept(previous);

    expect(accepted).toEqual(incoming);
    expect(accepted).not.toBe(incoming);

    expect(session.getSnapshot()).toEqual({
      status: "opened",
      source: "link",
      canReturn: true,
    });
  });

  it("restores the previous accepted configuration", () => {
    const session = new IncomingExperiment();

    const previous = configuration("Previous");

    session.offer(configuration("Incoming"), "link");
    session.accept(previous);

    const restored = session.returnToPrevious();

    expect(restored).toEqual(previous);
    expect(restored).not.toBe(previous);

    expect(session.getSnapshot()).toEqual({
      status: "idle",
    });
  });

  it("does not merge later incoming edits into previous work", () => {
    const session = new IncomingExperiment();

    const previous = configuration("Previous");

    session.offer(configuration("Incoming"), "file");

    const opened = session.accept(previous);

    const edited: ExperimentConfiguration = {
      ...opened,

      current: {
        ...opened.current,

        model: {
          ...opened.current.model,
          threshold: 0.73,
        },
      },
    };

    expect(edited.current.model.threshold).toBe(0.73);

    const restored = session.returnToPrevious();

    expect(restored.current.model.threshold).toBe(
      previous.current.model.threshold,
    );

    expect(restored.presentation.content.label).toBe("Previous");
  });

  it("finishes the session only through an explicit action", () => {
    const session = new IncomingExperiment();

    session.offer(configuration("Incoming"), "link");
    session.accept(configuration("Previous"));

    session.keepCurrent();

    expect(session.getSnapshot()).toEqual({
      status: "idle",
    });

    expect(() => session.returnToPrevious()).toThrow("no-previous-experiment");
  });

  it("does not replace an existing pending proposal", () => {
    const session = new IncomingExperiment();

    session.offer(configuration("First"), "link");

    expect(() => session.offer(configuration("Second"), "file")).toThrow(
      "incoming-session-active",
    );

    const snapshot = session.getSnapshot();

    if (snapshot.status !== "pending") {
      throw new Error("Expected the original proposal");
    }

    expect(snapshot.configuration.presentation.content.label).toBe("First");
  });

  it("does not overwrite the previous-work snapshot", () => {
    const session = new IncomingExperiment();

    session.offer(configuration("Incoming"), "link");
    session.accept(configuration("Previous"));

    expect(() => session.offer(configuration("Another"), "file")).toThrow(
      "incoming-session-active",
    );

    expect(session.returnToPrevious().presentation.content.label).toBe(
      "Previous",
    );
  });

  it("requires a pending proposal for acceptance", () => {
    const session = new IncomingExperiment();

    expect(() => session.accept(configuration("Current"))).toThrow(
      "no-pending-experiment",
    );
  });

  it("does not change the session when offered data is invalid", () => {
    const session = new IncomingExperiment();
    const input = configuration("Invalid");

    expect(() =>
      session.offer(
        {
          ...input,

          current: {
            ...input.current,

            model: {
              ...input.current.model,
              weights: [0, 0, 0],
            },
          },
        },
        "link",
      ),
    ).toThrow("zero-weights");

    expect(session.getSnapshot()).toEqual({
      status: "idle",
    });
  });

  it("retains a proposal if the current configuration is rejected", () => {
    const session = new IncomingExperiment();
    const current = configuration("Current");

    session.offer(configuration("Incoming"), "link");

    expect(() =>
      session.accept({
        ...current,

        current: {
          ...current.current,

          model: {
            ...current.current.model,
            weights: [0, 0, 0],
          },
        },
      }),
    ).toThrow("zero-weights");

    expect(session.getSnapshot().status).toBe("pending");
  });
});
