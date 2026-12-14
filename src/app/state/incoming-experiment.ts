import { copyConfiguration } from "../../domain/experiment/configuration";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

export type IncomingSource = "link" | "file";

export type IncomingSnapshot =
  | {
      readonly status: "idle";
    }
  | {
      readonly status: "pending";
      readonly source: IncomingSource;
      readonly configuration: ExperimentConfiguration;
    }
  | {
      readonly status: "opened";
      readonly source: IncomingSource;
      readonly canReturn: true;
    };

interface PendingExperiment {
  readonly source: IncomingSource;
  readonly configuration: ExperimentConfiguration;
}

interface OpenedExperiment {
  readonly source: IncomingSource;
  readonly previous: ExperimentConfiguration;
}

export class IncomingExperimentError extends Error {
  constructor(
    public readonly code:
      | "incoming-session-active"
      | "no-pending-experiment"
      | "no-previous-experiment",
  ) {
    super(code);
    this.name = "IncomingExperimentError";
  }
}

/**
 * One incoming experiment transaction.
 *
 * Does not:
 * - parse untrusted JSON;
 * - change the application store;
 * - write browser storage;
 * - alter browser history;
 * - resolve system preferences.
 *
 * External input must pass its format parser before offer().
 */
export class IncomingExperiment {
  private pending: PendingExperiment | null = null;
  private opened: OpenedExperiment | null = null;

  getSnapshot(): IncomingSnapshot {
    if (this.pending) {
      return {
        status: "pending",
        source: this.pending.source,

        configuration: copyConfiguration(this.pending.configuration),
      };
    }

    if (this.opened) {
      return {
        status: "opened",
        source: this.opened.source,
        canReturn: true,
      };
    }

    return { status: "idle" };
  }

  /**
   * Prepare a proposal without modifying the current experiment.
   */
  offer(configuration: ExperimentConfiguration, source: IncomingSource): void {
    if (this.pending || this.opened) {
      throw new IncomingExperimentError("incoming-session-active");
    }

    /*
     * Validate and copy before changing internal state.
     */
    const accepted = copyConfiguration(configuration);

    this.pending = {
      source,
      configuration: accepted,
    };
  }

  /**
   * Reject the proposal.
   * The application's current configuration was never changed.
   */
  dismiss(): void {
    this.pending = null;
  }

  /**
   * Capture the current accepted configuration and return
   * the incoming configuration for an atomic store replacement.
   *
   * Unsaved invalid editor drafts are not part of configuration.
   * The UI must explain their replacement before calling accept().
   */
  accept(current: ExperimentConfiguration): ExperimentConfiguration {
    const pending = this.pending;

    if (!pending) {
      throw new IncomingExperimentError("no-pending-experiment");
    }

    /*
     * Prepare both snapshots before committing this transition.
     */
    const previous = copyConfiguration(current);

    const incoming = copyConfiguration(pending.configuration);

    this.opened = {
      source: pending.source,
      previous,
    };

    this.pending = null;

    return incoming;
  }

  /**
   * Return the saved accepted configuration.
   *
   * Edits to the opened incoming experiment are not merged
   * into the saved previous configuration.
   */
  returnToPrevious(): ExperimentConfiguration {
    if (!this.opened) {
      throw new IncomingExperimentError("no-previous-experiment");
    }

    const previous = copyConfiguration(this.opened.previous);

    this.opened = null;

    return previous;
  }

  /**
   * Explicitly finish the incoming session and discard its
   * return snapshot.
   *
   * Does not save the current experiment to storage.
   * The UI should offer JSON/share before abandoning needed data.
   */
  keepCurrent(): void {
    this.opened = null;
  }
}
