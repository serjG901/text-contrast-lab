import type { ComparisonLabels } from "../../components/experiment-comparison/experiment-comparison";

import type { CodeExportLabels } from "../../components/code-export/code-export";

import type { ShareDialogLabels } from "../../components/share-dialog/share-dialog";

export interface ApplicationLabels {
  readonly page: {
    readonly tagline: string;
    readonly skip: string;
    readonly preferences: string;

    readonly switchToRussian: string;
    readonly switchToEnglish: string;

    readonly switchToLight: string;
    readonly switchToDark: string;

    readonly systemTheme: string;
    readonly manualTheme: string;
    readonly storageWarning: string;

    readonly sampleSettings: string;
    readonly sampleHeading: string;
    readonly sampleDescription: string;

    readonly modelSettings: string;
    readonly modelDescription: string;

    readonly sampleKind: string;
    readonly block: string;
    readonly tag: string;
    readonly button: string;

    readonly visibleState: string;
    readonly defaultState: string;
    readonly hoverState: string;
    readonly activeState: string;

    readonly interactiveStates: string;
    readonly interactiveHint: string;

    readonly share: string;
    readonly openProject: string;
    readonly invalidDrafts: string;
    readonly settingsError: string;
    readonly forcedColors: string;
    readonly executionFailure: string;

    readonly footer: string;
    readonly scope: string;
    readonly transparencyNote: string;
    readonly executionNote: string;
  };

  readonly comparison: ComparisonLabels;
  readonly codeExport: CodeExportLabels;
  readonly shareDialog: ShareDialogLabels;

  readonly verification: {
    readonly running: string;
    readonly completed: string;
    readonly checks: string;
    readonly matches: string;
    readonly differs: string;
    readonly unavailable: string;
    readonly forcedColors: string;
    readonly failed: string;
    readonly scope: string;
  };

  readonly incoming: {
    readonly heading: string;
    readonly description: string;
    readonly invalidDraftWarning: string;
    readonly environmentNotice: string;
    readonly accept: string;
    readonly dismiss: string;

    readonly openedFromLink: string;
    readonly openedFromFile: string;
    readonly returnPrevious: string;
    readonly keepCurrent: string;

    readonly returnHeading: string;
    readonly returnWarning: string;
    readonly confirmReturn: string;
    readonly cancelReturn: string;

    readonly invalidLink: string;
    readonly invalidFile: string;
    readonly unsupportedVersion: string;
    readonly tooLarge: string;
    readonly sessionActive: string;
  };
}
