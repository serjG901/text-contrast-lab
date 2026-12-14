import "./experiment-comparison.css";

import { ExperimentComparison } from "./experiment-comparison";

export { ExperimentComparison };

export type {
  ComparisonValue,
  ComparisonLabels,
} from "./experiment-comparison";

export function registerExperimentComparison(): void {
  if (!customElements.get("tcl-experiment-comparison")) {
    customElements.define("tcl-experiment-comparison", ExperimentComparison);
  }
}
