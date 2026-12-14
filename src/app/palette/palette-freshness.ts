import type { ExperimentConfiguration } from "../../domain/experiment/configuration";

import { paletteColorKey } from "../../domain/palette/palette-snapshot";

import type { PaletteSnapshot } from "../../domain/palette/palette-snapshot";

export interface PaletteFreshnessInput {
  readonly snapshot: PaletteSnapshot;

  readonly configuration: ExperimentConfiguration;

  /**
   * Identity of the source definition used for this applied result.
   * Includes source metadata, not just numerical colors.
   */
  readonly appliedSourceKey: string;

  /**
   * Current valid source definition identity.
   * null means the current source has no valid definition.
   *
   * Source generation must not be performed to obtain this key.
   */
  readonly currentSourceKey: string | null;

  /**
   * Current active experiment-editor drafts are valid.
   * An invalid draft does not invalidate the old applied result.
   */
  readonly experimentDraftsValid: boolean;
}

export interface PaletteFreshness {
  readonly sourceChanged: boolean;
  readonly colorConditionsChanged: boolean;
  readonly presentationChanged: boolean;
  readonly invalidDrafts: boolean;
}

/**
 * Identity of the visible presentation captured by Apply.
 *
 * Excludes:
 * - viewing state and transient interaction;
 * - inactive sample-kind geometry;
 * - flags describing whether content is custom;
 * - font-resource loading state and temporary FontBinding.
 *
 * A resource's availability is not part of portable configuration.
 */
export function palettePresentationKey(
  configuration: ExperimentConfiguration,
): string {
  const presentation = configuration.presentation;

  return JSON.stringify({
    kind: presentation.kind,

    content: presentation.content,

    geometry: presentation.geometry[presentation.kind],

    typography: presentation.typography,
  });
}

/**
 * Compare current accepted conditions with one applied snapshot.
 *
 * Does not generate colors, evaluate CSS, mutate inputs or choose
 * localized messages.
 *
 * Source changes and numerical color-condition changes are separate.
 * A source edit may change colors, names or provenance; without
 * generation this function does not claim which of those changed.
 */
export function comparePaletteFreshness(
  input: PaletteFreshnessInput,
): PaletteFreshness {
  const {
    snapshot,
    configuration,
    appliedSourceKey,
    currentSourceKey,
    experimentDraftsValid,
  } = input;

  return {
    sourceChanged:
      currentSourceKey !== null && currentSourceKey !== appliedSourceKey,

    colorConditionsChanged:
      paletteColorKey(configuration, snapshot.colors) !== snapshot.colorKey,

    presentationChanged:
      palettePresentationKey(configuration) !==
      palettePresentationKey(snapshot.configuration),

    invalidDrafts: !experimentDraftsValid || currentSourceKey === null,
  };
}
