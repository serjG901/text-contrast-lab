import { opaque } from "../colors/srgb";

import type { OpaqueSRGB } from "../colors/srgb";

import { copyWeightedModel, originalModel } from "../models/weighted-rgb";

import type { WeightedRGBModel } from "../models/weighted-rgb";

import { copyTextPaints, defaultTextPaints } from "./evaluate";

import type { TextPaints } from "./evaluate";

import {
  assertContent,
  assertGeometry,
  assertSampleKind,
  defaultGeometry,
} from "./presentation";

import type { SampleContent, SampleGeometry, SampleKind } from "./presentation";

import { assertTypography, defaultTypography } from "../typography/typography";

import type { Typography } from "../typography/typography";

import { resolveScene, STATES } from "../scene/scene";

import type { Scene, State, TextPolicy } from "../scene/scene";

import {
  defaultBackground,
  defaultStateSettings,
  defaultTextPolicy,
} from "../scene/defaults";

export interface WeightedVariant {
  readonly model: WeightedRGBModel;
  readonly paints: TextPaints;
}

export interface ExperimentConfiguration {
  readonly version: 2;

  readonly scene: Scene;
  readonly textPolicy: TextPolicy;

  readonly current: WeightedVariant;
  readonly pinned: WeightedVariant | null;

  readonly presentation: {
    readonly kind: SampleKind;

    readonly geometry: Readonly<Record<SampleKind, SampleGeometry>>;

    readonly typography: Typography;
    readonly content: SampleContent;

    readonly customLabel: boolean;
    readonly customText: boolean;
  };

  readonly viewing: {
    readonly state: State;
    readonly interactiveStates: boolean;
  };
}

export function copyVariant(variant: WeightedVariant): WeightedVariant {
  return {
    model: copyWeightedModel(variant.model),
    paints: copyTextPaints(variant.paints),
  };
}

/**
 * Returns a concrete initial backdrop color.
 * This function does not read system preferences.
 */
export function defaultBackdrop(dark: boolean): OpaqueSRGB {
  return opaque(dark ? [0, 0, 0] : [1, 1, 1]);
}

export function createExperiment(
  content: SampleContent,
  backdrop: OpaqueSRGB,
): ExperimentConfiguration {
  const configuration: ExperimentConfiguration = {
    version: 2,

    scene: {
      backdrop,
      background: defaultBackground(),
      states: defaultStateSettings(),
    },

    textPolicy: defaultTextPolicy(),

    current: {
      model: originalModel(),
      paints: defaultTextPaints(),
    },

    pinned: null,

    presentation: {
      kind: "block",

      geometry: {
        block: defaultGeometry("block"),
        tag: defaultGeometry("tag"),
        button: defaultGeometry("button"),
      },

      typography: defaultTypography(),

      content: {
        label: content.label,
        text: content.text,
      },

      customLabel: false,
      customText: false,
    },

    viewing: {
      state: "default",
      interactiveStates: false,
    },
  };

  return copyConfiguration(configuration);
}

/**
 * Internal typed validation.
 * Not a parser for arbitrary external JSON.
 */
export function assertConfiguration(
  configuration: ExperimentConfiguration,
): void {
  if (configuration.version !== 2) {
    throw new Error("unsupported-configuration-version");
  }

  resolveScene(configuration.scene);

  copyVariant(configuration.current);

  if (configuration.pinned !== null) {
    copyVariant(configuration.pinned);
  }

  if (
    configuration.textPolicy !== "preserve-default" &&
    configuration.textPolicy !== "recalculate"
  ) {
    throw new Error("invalid-text-policy");
  }

  const presentation = configuration.presentation;

  assertSampleKind(presentation.kind);

  for (const kind of ["block", "tag", "button"] as const) {
    assertGeometry(presentation.geometry[kind]);
  }

  assertTypography(presentation.typography);
  assertContent(presentation.content);

  if (
    typeof presentation.customLabel !== "boolean" ||
    typeof presentation.customText !== "boolean"
  ) {
    throw new Error("invalid-content-origin");
  }

  if (!STATES.includes(configuration.viewing.state)) {
    throw new Error("invalid-view-state");
  }

  if (typeof configuration.viewing.interactiveStates !== "boolean") {
    throw new Error("invalid-interaction-mode");
  }
}

export function copyConfiguration(
  configuration: ExperimentConfiguration,
): ExperimentConfiguration {
  assertConfiguration(configuration);
  return structuredClone(configuration);
}
