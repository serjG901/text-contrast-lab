import { parseHex } from "../colors/srgb";

import type { ColorInput } from "../colors/srgb";

import type { Scene, TextPolicy } from "./scene";

export function defaultBackground(): ColorInput {
  return parseHex("#2080df");
}

export function defaultStateSettings(): Scene["states"] {
  return {
    hover: {
      kind: "shade",
      amount: -0.1,
    },

    active: {
      kind: "shade",
      amount: -0.2,
    },
  };
}

export function defaultTextPolicy(): TextPolicy {
  return "preserve-default";
}
