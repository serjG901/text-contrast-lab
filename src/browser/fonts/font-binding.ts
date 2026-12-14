import { assertFontChoice } from "../../domain/typography/typography";

import type { FontChoice } from "../../domain/typography/typography";

export interface LocalFontBinding {
  readonly kind: "local";

  /**
   * Temporary browser resource name.
   * Never serialize into an experiment.
   */
  readonly family: string;
}

export interface GoogleFontBinding {
  readonly kind: "google";

  /**
   * The provider family whose stylesheet and control faces
   * completed the explicit loading operation.
   */
  readonly family: string;
  readonly requestedWeight: number;
}

export type FontBinding = LocalFontBinding | GoogleFontBinding;

export interface FontResolution {
  readonly cssFamily: string;

  readonly status: "requested" | "resource-connected" | "resource-missing";
}

function quoteFamily(name: string): string {
  return `"${name.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function missing(
  choice: Extract<FontChoice, { kind: "local" | "google" }>,
): FontResolution {
  return {
    cssFamily: choice.fallback,
    status: "resource-missing",
  };
}

/**
 * Resolves presentation without loading anything.
 *
 * A binding is supplied only by an application resource owner
 * after an explicit successful load.
 *
 * It is not user consent by itself and is never restored
 * from JSON or URL data.
 */
export function resolveFontFamily(
  choice: FontChoice,
  binding?: FontBinding,
): FontResolution {
  assertFontChoice(choice);

  switch (choice.kind) {
    case "generic":
      return {
        cssFamily: choice.family,
        status: "requested",
      };

    case "named":
      return {
        cssFamily: `${quoteFamily(choice.name)}, ${choice.fallback}`,

        status: "requested",
      };

    case "local":
      if (!binding || binding.kind !== "local") {
        return missing(choice);
      }

      if (!/^tcl-local-font-[1-9]\d*$/u.test(binding.family)) {
        throw new Error("invalid-font-binding");
      }

      return {
        cssFamily: `${quoteFamily(binding.family)}, ${choice.fallback}`,

        status: "resource-connected",
      };

    case "google":
      if (!binding || binding.kind !== "google") {
        return missing(choice);
      }

      /*
       * A previously loaded different family or weight
       * must not be reported as the requested resource.
       */
      if (
        binding.family !== choice.description.family ||
        binding.requestedWeight !== choice.description.requestedWeight
      ) {
        return missing(choice);
      }

      return {
        cssFamily:
          `${quoteFamily(choice.description.family)}, ` + choice.fallback,

        status: "resource-connected",
      };
  }
}
