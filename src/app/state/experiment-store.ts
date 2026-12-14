import {
  copyConfiguration,
  copyVariant,
} from "../../domain/experiment/configuration";

import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

export interface ExperimentSnapshot {
  readonly revision: number;
  readonly configuration: ExperimentConfiguration;
}

export type ExperimentListener = (snapshot: ExperimentSnapshot) => void;

export class ExperimentStore {
  private configuration: ExperimentConfiguration;
  private revision = 0;

  private readonly listeners = new Set<ExperimentListener>();

  constructor(initial: ExperimentConfiguration) {
    this.configuration = copyConfiguration(initial);
  }

  getSnapshot(): ExperimentSnapshot {
    return {
      revision: this.revision,
      configuration: copyConfiguration(this.configuration),
    };
  }

  subscribe(listener: ExperimentListener): () => void {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Atomic replacement:
   * validate/copy first, then commit and notify.
   *
   * A rejected configuration leaves the previous state intact.
   */
  replace(next: ExperimentConfiguration): void {
    const accepted = copyConfiguration(next);

    this.configuration = accepted;
    this.revision++;

    this.notify();
  }

  pinCurrent(): void {
    const current = this.configuration;

    this.replace({
      ...current,
      pinned: copyVariant(current.current),
    });
  }

  restorePinned(): boolean {
    const pinned = this.configuration.pinned;

    if (pinned === null) return false;

    this.replace({
      ...this.configuration,
      current: copyVariant(pinned),
    });

    return true;
  }

  removePinned(): void {
    if (this.configuration.pinned === null) return;

    this.replace({
      ...this.configuration,
      pinned: null,
    });
  }

  private notify(): void {
    /*
     * Separate snapshots prevent a consumer from changing
     * the data received by another consumer.
     */
    for (const listener of [...this.listeners]) {
      listener(this.getSnapshot());
    }
  }
}
