import {
  createExperiment,
  defaultBackdrop,
} from "../domain/experiment/configuration";

import type { ExperimentConfiguration } from "../domain/experiment/configuration";

import { assertSampleKind } from "../domain/experiment/presentation";

import type { SampleKind } from "../domain/experiment/presentation";

import type { State } from "../domain/scene/scene";

import { ExperimentStore } from "./state/experiment-store";

import { IncomingExperiment } from "./state/incoming-experiment";

import { Preferences } from "./preferences/preferences";

import { createSafeStorage } from "./preferences/storage";

import { executeExperiment } from "../browser/color-execution/execute-experiment";

import type { ExecutedExperiment } from "../browser/color-execution/execute-experiment";

import { verifyExport } from "../browser/verification/verify-export";

import type { ExportVerificationReport } from "../browser/verification/verify-export";

import {
  decodeExperimentFragment,
  ShareLinkError,
} from "../formats/share-link/share-link";

import {
  MAX_PROJECT_BYTES,
  parseProjectJSON,
  ProjectFormatError,
} from "../formats/project/project-format";

import { registerSceneEditor } from "../components/scene-editor";

import type {
  BackdropMode,
  SceneChangeDetail,
  SceneEditor,
} from "../components/scene-editor";

import { registerGeometryEditor } from "../components/geometry-editor";

import type {
  GeometryChangeDetail,
  GeometryEditor,
} from "../components/geometry-editor";

import { registerTextEditor } from "../components/text-editor";

import type { TextChangeDetail, TextEditor } from "../components/text-editor";

import { registerModelEditor } from "../components/model-editor";

import type {
  ModelAction,
  ModelChangeDetail,
  ModelEditor,
} from "../components/model-editor";

import { registerExperimentComparison } from "../components/experiment-comparison";

import type { ExperimentComparison } from "../components/experiment-comparison";

import { registerCodeExport } from "../components/code-export";

import type {
  CodeExport,
  ExportVerificationRequest,
} from "../components/code-export";

import { registerShareDialog } from "../components/share-dialog";

import type { ShareDialog } from "../components/share-dialog";

import { registerConfirmDialog } from "../components/confirm-dialog";

import type {
  ConfirmDialog,
  ConfirmationContent,
} from "../components/confirm-dialog";

import { getLocale } from "../i18n/r1";

import { createDisclosureStatus } from "../ui/disclosure/disclosure-status";

import { FontController } from "./fonts/font-controller";

import type { LocalFontLoadRequest } from "../components/local-font-picker/local-font-picker";

import { fontResourceStatuses } from "../i18n/r1/font-resources";

import type { GoogleFontRequest } from "../browser/fonts/google-font";

import { exportReportTone } from "../browser/verification/report-tone";

import type { StatusPresentation } from "../ui/status/status";

import { StatusView } from "../ui/status/status-view";

import { PaletteController } from "./palette/palette-controller";

import { PaletteApplication } from "./palette/palette-application";

import { paletteSettingsLabels } from "../i18n/r1/palette-settings";

import { paletteApplicationLabels } from "../i18n/r1/palette-application";

import { takePaletteColor } from "../domain/palette/take-palette-color";

import type { PaletteTakeRequest } from "../components/palette-results";

import { paletteTransferLabels } from "../i18n/r1/palette-transfer";

interface EditorValidityDetail {
  readonly editor: "scene" | "geometry" | "text" | "model";
  readonly kind?: SampleKind;
  readonly valid: boolean;
}

type IncomingProblem =
  | "invalidLink"
  | "invalidFile"
  | "unsupportedVersion"
  | "tooLarge"
  | "sessionActive";

type ConfirmationKind = "incoming" | "return" | "palette-clear";

interface VerificationRecord {
  readonly artifactKey: string;
  readonly status: "running" | "completed" | "error";
  readonly report?: ExportVerificationReport;
}

export interface ApplicationHandle {
  dispose(): void;
}

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);

  if (!element) {
    throw new Error(`Required element not found: ${selector}`);
  }

  return element;
}

function eventDetail<T>(event: Event): T {
  return (event as CustomEvent<T>).detail;
}

function systemLanguages(): readonly string[] {
  return navigator.languages.length > 0
    ? navigator.languages
    : [navigator.language];
}

function colorExecutionKey(
  configuration: ExperimentConfiguration,
  forcedColors: boolean,
): string {
  /*
   * Presentation and transient viewing state are excluded.
   * All three color states are evaluated together.
   */
  return JSON.stringify({
    scene: configuration.scene,
    policy: configuration.textPolicy,
    current: configuration.current,
    pinned: configuration.pinned,
    forcedColors,
  });
}

function experimentModelsKey(configuration: ExperimentConfiguration): string {
  return JSON.stringify({
    current: configuration.current,
    pinned: configuration.pinned,
  });
}

export function bootstrap(): ApplicationHandle {
  registerSceneEditor();
  registerGeometryEditor();
  registerTextEditor();
  registerModelEditor();
  registerExperimentComparison();
  registerCodeExport();
  registerShareDialog();
  registerConfirmDialog();

  const nodes = {
    skip: required<HTMLAnchorElement>("#skip-link"),
    tagline: required<HTMLElement>("#app-tagline"),

    preferences: required<HTMLElement>("#interface-preferences"),
    language: required<HTMLButtonElement>("#language-toggle"),
    theme: required<HTMLButtonElement>("#theme-toggle"),
    themeMode: required<HTMLElement>("#theme-mode"),

    storageNotice: required<HTMLElement>("#storage-notice"),
    forcedNotice: required<HTMLElement>("#forced-colors-notice"),
    draftNotice: required<HTMLElement>("#draft-notice"),
    executionNotice: required<HTMLElement>("#execution-notice"),
    incomingError: required<HTMLElement>("#incoming-error"),

    incomingSession: required<HTMLElement>("#incoming-session"),
    incomingSessionHeading: required<HTMLElement>("#incoming-session-heading"),

    returnPrevious: required<HTMLButtonElement>("#return-previous"),
    keepIncoming: required<HTMLButtonElement>("#keep-incoming"),

    sampleSettingsHeading: required<HTMLElement>("#sample-settings-heading"),

    sampleHeading: required<HTMLElement>("#sample-heading"),
    sampleDescription: required<HTMLElement>("#sample-description"),

    paletteTransferNotice: required<HTMLElement>("#palette-transfer-notice"),

    kindLabel: required<HTMLElement>("#sample-kind-label"),
    kind: required<HTMLSelectElement>("#sample-kind"),

    kindBlock: required<HTMLOptionElement>("#kind-block"),
    kindTag: required<HTMLOptionElement>("#kind-tag"),
    kindButton: required<HTMLOptionElement>("#kind-button"),

    stateLabel: required<HTMLElement>("#visible-state-label"),
    state: required<HTMLSelectElement>("#visible-state"),

    viewDefault: required<HTMLOptionElement>("#view-default"),
    viewHover: required<HTMLOptionElement>("#view-hover"),
    viewActive: required<HTMLOptionElement>("#view-active"),

    interactive: required<HTMLInputElement>("#interactive-states"),
    interactiveLabel: required<HTMLElement>("#interactive-states-label"),

    interactiveHint: required<HTMLElement>("#interactive-hint"),

    share: required<HTMLButtonElement>("#share-experiment"),
    openProject: required<HTMLButtonElement>("#open-experiment"),
    projectFile: required<HTMLInputElement>("#experiment-file"),

    transparencyNote: required<HTMLElement>("#transparency-note"),
    executionNote: required<HTMLElement>("#execution-note"),

    modelHeading: required<HTMLElement>("#model-settings-heading"),
    modelDescription: required<HTMLElement>("#model-description"),

    scope: required<HTMLElement>("#app-scope"),
    author: required<HTMLElement>("#app-author"),

    sceneEditor: required<SceneEditor>("#scene-editor"),
    geometryEditor: required<GeometryEditor>("#geometry-editor"),
    textEditor: required<TextEditor>("#text-editor"),
    modelEditor: required<ModelEditor>("#model-editor"),

    comparison: required<ExperimentComparison>("#experiment-comparison"),

    codeExport: required<CodeExport>("#code-export"),
    shareDialog: required<ShareDialog>("#share-dialog"),
  };

  /*
   * One application-owned confirmation dialog.
   * It is not duplicated for each action.
   */
  const confirmation = document.createElement(
    "tcl-confirm-dialog",
  ) as ConfirmDialog;

  document.body.append(confirmation);

  const listeners = new AbortController();

  const noticeViews = {
    storage: new StatusView(nodes.storageNotice),
    forcedColors: new StatusView(nodes.forcedNotice),
    drafts: new StatusView(nodes.draftNotice),
    execution: new StatusView(nodes.executionNotice),
    incoming: new StatusView(nodes.incomingError),

    paletteTransfer: new StatusView(nodes.paletteTransferNotice),
  };

  const disclosureStatus = createDisclosureStatus(
    required<HTMLElement>("#main-content"),
  );
  const systemTheme = matchMedia("(prefers-color-scheme: dark)");
  const forcedColors = matchMedia("(forced-colors: active)");

  const preferences = new Preferences(
    createSafeStorage(() => window.localStorage),
    {
      theme: systemTheme.matches ? "dark" : "light",
      languages: systemLanguages(),
    },
  );

  let locale = getLocale(preferences.getSnapshot().language);

  let paletteLanguage = preferences.getSnapshot().language;

  const paletteHeading = required<HTMLElement>("#palette-settings-heading");

  const initialPaletteLabels = paletteSettingsLabels(paletteLanguage);

  paletteHeading.textContent = initialPaletteLabels.heading;

  const paletteSettings = new PaletteController(
    required<HTMLElement>("#palette-settings"),
    initialPaletteLabels,
    {
      confirmClear: requestPaletteClear,
    },
  );

  const paletteResultsSection = required<HTMLElement>(
    "#palette-results-section",
  );

  const paletteResultsHeading = required<HTMLElement>(
    "#palette-results-heading",
  );

  const initialPaletteApplicationLabels =
    paletteApplicationLabels(paletteLanguage);

  paletteResultsHeading.textContent =
    initialPaletteApplicationLabels.results.region;

  const paletteApplication = new PaletteApplication(
    required<HTMLElement>("#palette-application"),
    paletteResultsSection,
    initialPaletteApplicationLabels,
  );

  /*
   * Place the results component inside the wide container while
   * retaining the complete section as the visibility boundary.
   */
  required<HTMLElement>("#palette-results").append(
    paletteResultsSection.querySelector("tcl-palette-results")!,
  );

  paletteApplication.setDefinition(paletteSettings.definition);

  const store = new ExperimentStore(
    createExperiment(
      locale.defaultContent,
      defaultBackdrop(systemTheme.matches),
    ),
  );

  const incoming = new IncomingExperiment();

  let backdropMode: BackdropMode = "system";
  let previousBackdropMode: BackdropMode | null = null;

  const validity = {
    scene: true,
    text: true,
    model: true,
    geometry: {
      block: true,
      tag: true,
      button: true,
    },
  };

  let executed: ExecutedExperiment | null = null;
  let executedKey: string | null = null;

  let executionFailed = false;
  let incomingProblem: IncomingProblem | null = null;

  /*
   * Provenance of the latest explicit palette-to-sample transfer.
   *
   * Keys are used only for equality checks, not as portable data.
   * A later accepted scene/policy change ends this comparison context.
   */
  let paletteTransferContext: {
    readonly sceneKey: string;
    readonly modelsKey: string;
  } | null = null;

  let paletteTransferFailed = false;

  let verification: VerificationRecord | null = null;
  let verificationController: AbortController | null = null;
  let activeArtifactKey: string | null = null;

  let pendingConfirmation: ConfirmationKind | null = null;
  let confirmationSequence = 0;

  let frame: number | null = null;
  let rendering = false;
  let renderRequested = false;
  let disposed = false;
  const fonts = new FontController(
    (font) => {
      if (disposed) return;

      const { configuration } = store.getSnapshot();

      /*
       * Loading applies only the source description.
       * Current sample geometry, text and typography values remain.
       */
      store.replace({
        ...configuration,

        presentation: {
          ...configuration.presentation,

          typography: {
            ...configuration.presentation.typography,
            font,
          },
        },
      });
    },

    () => {
      scheduleRender();
    },
  );
  let fileReadSequence = 0;
  let readingProjectFile = false;

  function draftsValid(
    configuration = store.getSnapshot().configuration,
  ): boolean {
    return (
      validity.scene &&
      validity.text &&
      validity.model &&
      validity.geometry[configuration.presentation.kind]
    );
  }

  function scheduleRender(): void {
    if (disposed) return;

    if (rendering) {
      renderRequested = true;
      return;
    }

    if (frame !== null) return;

    frame = requestAnimationFrame(() => {
      frame = null;
      render();
    });
  }

  function verificationPresentation(): StatusPresentation {
    const labels = locale.application.verification;

    if (!verification) {
      return {
        tone: "neutral",
        message: "",
      };
    }

    if (verification.status === "running") {
      return {
        tone: "loading",
        message: labels.running,
      };
    }

    if (verification.status === "error" || !verification.report) {
      return {
        tone: "error",
        message: labels.failed,
      };
    }

    const report = verification.report;

    if (report.status === "forced-colors") {
      return {
        tone: "warning",
        message: labels.forcedColors,
      };
    }

    const matches = report.checks.filter(
      (check) => check.status === "matches",
    ).length;

    const differs = report.checks.filter(
      (check) => check.status === "differs",
    ).length;

    const unavailable = report.checks.length - matches - differs;

    const number = new Intl.NumberFormat(preferences.getSnapshot().language);

    return {
      tone: exportReportTone(report),

      message: [
        labels.completed,
        `${labels.checks}: ${number.format(report.checks.length)}.`,
        `${labels.matches}: ${number.format(matches)}.`,
        `${labels.differs}: ${number.format(differs)}.`,
        `${labels.unavailable}: ${number.format(unavailable)}.`,
        labels.scope,
      ].join(" "),
    };
  }

  async function requestPaletteClear(
    content: ConfirmationContent,
    opener: HTMLElement,
  ): Promise<boolean> {
    if (disposed || pendingConfirmation !== null) {
      return false;
    }

    const sequence = ++confirmationSequence;

    pendingConfirmation = "palette-clear";
    scheduleRender();

    try {
      const accepted = await confirmation.request(content, opener);

      return accepted && !disposed && sequence === confirmationSequence;
    } finally {
      if (!disposed && sequence === confirmationSequence) {
        pendingConfirmation = null;
        scheduleRender();
      }
    }
  }

  function confirmationContent(kind: ConfirmationKind): ConfirmationContent {
    if (kind === "palette-clear") {
      return paletteSettingsLabels(preferences.getSnapshot().language)
        .clearConfirmation;
    }

    const labels = locale.application.incoming;

    if (kind === "return") {
      return {
        heading: labels.returnHeading,
        description: labels.returnWarning,
        accept: labels.confirmReturn,
        cancel: labels.cancelReturn,
      };
    }

    return {
      heading: labels.heading,
      description: labels.description,

      warning: draftsValid() ? undefined : labels.invalidDraftWarning,

      note: labels.environmentNotice,

      accept: labels.accept,
      cancel: labels.dismiss,
    };
  }

  function updateStaticPresentation(): void {
    const preference = preferences.getSnapshot();
    const labels = locale.application.page;

    document.documentElement.lang = preference.language;
    document.documentElement.dataset.theme = preference.theme;

    /*
     * Palette labels change only with language.
     * Ordinary R1 renders must not rebuild import preview lists.
     */
    if (paletteLanguage !== preference.language) {
      paletteLanguage = preference.language;

      const nextPaletteLabels = paletteSettingsLabels(paletteLanguage);

      paletteHeading.textContent = nextPaletteLabels.heading;
      paletteSettings.labels = nextPaletteLabels;

      const nextApplicationLabels = paletteApplicationLabels(paletteLanguage);

      paletteResultsHeading.textContent = nextApplicationLabels.results.region;

      paletteApplication.labels = nextApplicationLabels;
    }

    nodes.skip.textContent = labels.skip;
    nodes.tagline.textContent = labels.tagline;

    nodes.preferences.setAttribute("aria-label", labels.preferences);

    nodes.language.setAttribute(
      "aria-label",
      preference.language === "ru"
        ? labels.switchToEnglish
        : labels.switchToRussian,
    );

    nodes.theme.setAttribute(
      "aria-label",
      preference.theme === "dark" ? labels.switchToLight : labels.switchToDark,
    );

    nodes.themeMode.textContent =
      preference.themeMode === "system"
        ? labels.systemTheme
        : labels.manualTheme;

    nodes.storageNotice.hidden = !preference.storageFailed;

    noticeViews.storage.set(
      preference.storageFailed
        ? {
            tone: "warning",
            message: labels.storageWarning,
          }
        : null,
    );

    nodes.forcedNotice.hidden = !forcedColors.matches;

    noticeViews.forcedColors.set(
      forcedColors.matches
        ? {
            tone: "warning",
            message: labels.forcedColors,
          }
        : null,
    );

    nodes.sampleSettingsHeading.textContent = labels.sampleSettings;
    nodes.sampleHeading.textContent = labels.sampleHeading;
    nodes.sampleDescription.textContent = labels.sampleDescription;

    const transferLabels = paletteTransferLabels(preference.language);

    const currentConfiguration = store.getSnapshot().configuration;

    const transferModelsDiffer =
      paletteTransferContext !== null &&
      experimentModelsKey(currentConfiguration) !==
        paletteTransferContext.modelsKey;

    noticeViews.paletteTransfer.set(
      paletteTransferFailed
        ? {
            tone: "error",
            message: transferLabels.failed,
          }
        : transferModelsDiffer
          ? {
              tone: "warning",
              message: transferLabels.modelDifference,
            }
          : null,
    );

    nodes.kindLabel.textContent = labels.sampleKind;
    nodes.kindBlock.textContent = labels.block;
    nodes.kindTag.textContent = labels.tag;
    nodes.kindButton.textContent = labels.button;

    nodes.stateLabel.textContent = labels.visibleState;
    nodes.viewDefault.textContent = labels.defaultState;
    nodes.viewHover.textContent = labels.hoverState;
    nodes.viewActive.textContent = labels.activeState;

    nodes.interactiveLabel.textContent = paletteApplicationLabels(
      preference.language,
    ).results.interactive;
    nodes.interactiveHint.textContent = labels.interactiveHint;

    nodes.share.textContent = labels.share;
    nodes.openProject.textContent = labels.openProject;

    nodes.openProject.disabled =
      readingProjectFile || pendingConfirmation !== null;

    nodes.openProject.setAttribute("aria-busy", String(readingProjectFile));

    nodes.transparencyNote.textContent = labels.transparencyNote;
    nodes.executionNote.textContent = labels.executionNote;

    nodes.modelHeading.textContent = labels.modelSettings;
    nodes.modelDescription.textContent = labels.modelDescription;

    nodes.scope.textContent = labels.scope;
    nodes.author.textContent = labels.footer;

    const incomingLabels = locale.application.incoming;
    const session = incoming.getSnapshot();

    nodes.incomingSession.hidden = session.status !== "opened";

    if (session.status === "opened") {
      nodes.incomingSessionHeading.textContent =
        session.source === "link"
          ? incomingLabels.openedFromLink
          : incomingLabels.openedFromFile;
    }

    nodes.returnPrevious.textContent = incomingLabels.returnPrevious;
    nodes.keepIncoming.textContent = incomingLabels.keepCurrent;

    nodes.incomingError.hidden = incomingProblem === null;

    noticeViews.incoming.set(
      incomingProblem
        ? {
            tone: incomingProblem === "sessionActive" ? "warning" : "error",

            message: incomingLabels[incomingProblem],
          }
        : null,
    );

    if (pendingConfirmation) {
      confirmation.content = confirmationContent(pendingConfirmation);
    }

    nodes.shareDialog.labels = locale.application.shareDialog;
  }

  function render(): void {
    if (disposed) return;

    rendering = true;
    renderRequested = false;

    try {
      const { configuration } = store.getSnapshot();

      const fontChoice = configuration.presentation.typography.font;

      fonts.reconcile(fontChoice);

      const fontBinding = fonts.bindingFor(fontChoice);
      const fontState = fonts.getSnapshot();

      updateStaticPresentation();

      nodes.sceneEditor.value = {
        scene: configuration.scene,
        backdropMode,
        systemBackdrop: defaultBackdrop(systemTheme.matches),
        textPolicy: configuration.textPolicy,
        labels: locale.editors.scene,
      };

      nodes.geometryEditor.value = {
        kind: configuration.presentation.kind,
        geometry:
          configuration.presentation.geometry[configuration.presentation.kind],
        labels: locale.editors.geometry,
      };

      nodes.textEditor.value = {
        data: {
          content: configuration.presentation.content,
          typography: configuration.presentation.typography,
          customLabel: configuration.presentation.customLabel,
          customText: configuration.presentation.customText,
        },

        labels: locale.editors.text,
      };

      const fontStatuses = fontResourceStatuses(
        preferences.getSnapshot().language,
        fontChoice,
        fontState,
        fontBinding !== undefined,
        configuration.presentation.typography.weight,
      );

      nodes.textEditor.fontResource = {
        loading: fontState.loading === "local",
        status: fontStatuses.local,
      };

      nodes.textEditor.googleFontResource = {
        loading: fontState.loading === "google",
        status: fontStatuses.google,
      };

      nodes.modelEditor.value = {
        current: configuration.current,
        hasPinned: configuration.pinned !== null,
        labels: locale.editors.model,
      };

      nodes.kind.value = configuration.presentation.kind;
      nodes.state.value = configuration.viewing.state;

      const sampleInteractionAvailable =
        configuration.presentation.kind === "button" &&
        configuration.viewing.state === "default";

      nodes.interactive.checked = configuration.viewing.interactiveStates;

      nodes.interactive.disabled = !sampleInteractionAvailable;

      /*
       * The label is the complete checkbox control:
       * hide its caption together with the input.
       */
      nodes.interactive.closest("label")!.hidden = !sampleInteractionAvailable;

      /*
       * The checkbox caption expresses the capability.
       * A separate interaction explanation is not needed.
       */
      nodes.interactiveHint.hidden = true;

      const key = colorExecutionKey(configuration, forcedColors.matches);

      if (key !== executedKey) {
        executedKey = key;

        try {
          executed = executeExperiment({
            scene: configuration.scene,
            textPolicy: configuration.textPolicy,
            current: configuration.current,
            pinned: configuration.pinned,
          });

          executionFailed = false;
        } catch (error) {
          executed = null;
          executionFailed = true;

          console.error("Experiment execution failed:", error);
        }
      }

      nodes.executionNotice.hidden = !executionFailed;

      noticeViews.execution.set(
        executionFailed
          ? {
              tone: "error",
              message: locale.application.page.executionFailure,
            }
          : null,
      );

      nodes.comparison.hidden = executed === null;

      if (executed) {
        nodes.comparison.value = {
          experiment: executed,

          kind: configuration.presentation.kind,
          content: configuration.presentation.content,

          geometry:
            configuration.presentation.geometry[
              configuration.presentation.kind
            ],

          typography: configuration.presentation.typography,
          fontBinding,

          state: configuration.viewing.state,

          interactiveStates: configuration.viewing.interactiveStates,

          labels: locale.application.comparison,
        };
      }

      const valid = draftsValid(configuration);

      paletteApplication.setContext({
        configuration,
        draftsValid: valid,
        forcedColors: forcedColors.matches,
        fontBinding,
      });

      nodes.draftNotice.hidden = valid;

      noticeViews.drafts.set(
        valid
          ? null
          : {
              tone: "warning",
              message: locale.application.page.invalidDrafts,
            },
      );

      nodes.share.disabled = !valid;

      nodes.codeExport.value = {
        configuration,

        /*
         * Explicit initial fallback, not a calculated guarantee.
         * A separate fallback editor can be added later.
         */
        fallback: configuration.current.paints.light,

        draftsValid: valid,
        verificationAllowed: !forcedColors.matches,

        labels: locale.application.codeExport,
      };

      nodes.codeExport.verification = verification
        ? {
            artifactKey: verification.artifactKey,
            status: verification.status,
            ...verificationPresentation(),
          }
        : null;

      disclosureStatus.refresh(locale.application.page.settingsError);
    } finally {
      rendering = false;

      if (renderRequested) {
        scheduleRender();
      }
    }
  }

  function replaceConfiguration(configuration: ExperimentConfiguration): void {
    verificationController?.abort();
    verificationController = null;

    const sceneKey = JSON.stringify({
      scene: configuration.scene,
      textPolicy: configuration.textPolicy,
    });

    /*
     * Once the user changes the transferred scene or policy,
     * it is no longer the same palette-row scenario.
     *
     * Model and presentation edits do not erase this provenance:
     * model differences remain observable independently.
     */
    if (
      paletteTransferContext !== null &&
      paletteTransferContext.sceneKey !== sceneKey
    ) {
      paletteTransferContext = null;
    }

    paletteTransferFailed = false;

    store.replace(configuration);
  }

  async function startVerification(
    request: ExportVerificationRequest,
  ): Promise<void> {
    verificationController?.abort();

    const controller = new AbortController();
    verificationController = controller;

    verification = {
      artifactKey: request.artifactKey,
      status: "running",
    };

    scheduleRender();

    try {
      const report = await verifyExport(
        request.artifact,
        request.configuration,
        controller.signal,
      );

      if (
        disposed ||
        controller.signal.aborted ||
        verificationController !== controller ||
        activeArtifactKey !== request.artifactKey
      ) {
        return;
      }

      verification = {
        artifactKey: request.artifactKey,
        status: "completed",
        report,
      };
    } catch (error) {
      if (
        disposed ||
        controller.signal.aborted ||
        verificationController !== controller ||
        activeArtifactKey !== request.artifactKey
      ) {
        return;
      }

      verification = {
        artifactKey: request.artifactKey,
        status: "error",
      };

      console.error("Export verification failed:", error);
    } finally {
      if (verificationController === controller) {
        verificationController = null;
        scheduleRender();
      }
    }
  }

  function clearExperimentFragment(): void {
    if (!window.location.hash.startsWith("#tcl=")) return;

    const url = new URL(window.location.href);
    url.hash = "";

    try {
      history.replaceState(history.state, "", url);
    } catch {
      /*
       * Failure to clean the address must not prevent working
       * with an already parsed experiment.
       */
    }
  }

  function resetEditorDrafts(): void {
    /*
     * Opening or restoring an experiment starts a separate context,
     * even if its scene happens to equal a transferred palette row.
     */
    paletteTransferContext = null;
    paletteTransferFailed = false;

    /*
     * Imported metadata must not automatically reconnect an
     * existing file, even if its name and size happen to match.
     */
    fonts.reset();
    nodes.textEditor.clearFontSelection();

    /*
     * Reconnection explicitly reloads accepted data in these editors.
     * Used only when the user confirms replacement of the experiment,
     * not during ordinary editing.
     */
    for (const editor of [
      nodes.sceneEditor,
      nodes.geometryEditor,
      nodes.textEditor,
      nodes.modelEditor,
    ]) {
      const marker = document.createComment("editor-position");
      editor.before(marker);
      editor.remove();
      marker.replaceWith(editor);
    }
  }

  function incomingFailure(
    error: unknown,
    source: "link" | "file",
  ): IncomingProblem {
    /*
     * ShareLinkError may wrap a ProjectFormatError.
     * Inspect the typed cause, not an exception's text.
     */
    const projectError =
      error instanceof ProjectFormatError
        ? error
        : error instanceof ShareLinkError &&
            error.cause instanceof ProjectFormatError
          ? error.cause
          : null;

    if (
      (error instanceof ShareLinkError && error.code === "too-long") ||
      projectError?.code === "too-large"
    ) {
      return "tooLarge";
    }

    if (
      (error instanceof ShareLinkError &&
        error.code === "unsupported-encoding") ||
      projectError?.code === "unsupported-version"
    ) {
      return "unsupportedVersion";
    }

    return source === "file" ? "invalidFile" : "invalidLink";
  }

  async function offerIncoming(
    configuration: ExperimentConfiguration,
    source: "link" | "file",
    opener: HTMLElement,
  ): Promise<void> {
    if (
      pendingConfirmation !== null ||
      incoming.getSnapshot().status !== "idle"
    ) {
      incomingProblem = "sessionActive";
      scheduleRender();
      return;
    }

    incoming.offer(configuration, source);
    incomingProblem = null;

    const sequence = ++confirmationSequence;
    pendingConfirmation = "incoming";

    scheduleRender();

    let accepted: boolean;

    try {
      accepted = await confirmation.request(
        confirmationContent("incoming"),
        opener,
      );
    } catch (error) {
      if (sequence === confirmationSequence) {
        pendingConfirmation = null;
        incoming.dismiss();
        scheduleRender();
      }

      throw error;
    }

    if (disposed || sequence !== confirmationSequence) return;

    pendingConfirmation = null;

    if (!accepted) {
      incoming.dismiss();

      if (source === "link") {
        clearExperimentFragment();
      }

      scheduleRender();
      return;
    }

    previousBackdropMode = backdropMode;

    const next = incoming.accept(store.getSnapshot().configuration);

    /*
     * A portable experiment supplies a concrete backdrop.
     * It must not be rebound to the recipient's system theme.
     */
    backdropMode = "custom";

    replaceConfiguration(next);
    resetEditorDrafts();

    if (source === "link") {
      clearExperimentFragment();
    }

    scheduleRender();
  }

  async function offerLink(): Promise<void> {
    const hash = window.location.hash;
    if (!hash.startsWith("#tcl=")) return;

    if (
      pendingConfirmation !== null ||
      incoming.getSnapshot().status !== "idle"
    ) {
      incomingProblem = "sessionActive";
      scheduleRender();
      return;
    }

    try {
      const configuration = decodeExperimentFragment(hash);
      if (!configuration) return;

      await offerIncoming(configuration, "link", nodes.share);
    } catch (error) {
      if (disposed) return;

      incomingProblem = incomingFailure(error, "link");
      console.error("Incoming link failed:", error);
      scheduleRender();
    }
  }

  async function openProjectFile(file: File): Promise<void> {
    if (
      pendingConfirmation !== null ||
      incoming.getSnapshot().status !== "idle"
    ) {
      incomingProblem = "sessionActive";
      scheduleRender();
      return;
    }

    const sequence = ++fileReadSequence;

    readingProjectFile = true;
    incomingProblem = null;
    scheduleRender();

    try {
      /*
       * Check file bytes before reading.
       * The parser independently checks UTF-8 size and structure.
       */
      if (file.size > MAX_PROJECT_BYTES) {
        throw new ProjectFormatError("too-large");
      }

      const text = await file.text();

      if (disposed || sequence !== fileReadSequence) return;

      const configuration = parseProjectJSON(text);

      readingProjectFile = false;

      await offerIncoming(configuration, "file", nodes.openProject);
    } catch (error) {
      if (disposed || sequence !== fileReadSequence) return;

      incomingProblem = incomingFailure(error, "file");
      console.error("Incoming JSON failed:", error);
    } finally {
      if (!disposed && sequence === fileReadSequence) {
        readingProjectFile = false;
        scheduleRender();
      }
    }
  }

  async function returnToPrevious(): Promise<void> {
    if (
      pendingConfirmation !== null ||
      incoming.getSnapshot().status !== "opened"
    ) {
      return;
    }

    pendingConfirmation = "return";
    scheduleRender();

    let accepted: boolean;

    try {
      accepted = await confirmation.request(
        confirmationContent("return"),
        nodes.returnPrevious,
      );
    } finally {
      pendingConfirmation = null;
      scheduleRender();
    }

    if (!accepted || disposed) return;

    backdropMode = previousBackdropMode ?? "custom";
    previousBackdropMode = null;

    let configuration = incoming.returnToPrevious();

    /*
     * Restore the previous live backdrop preference.
     * A system backdrop uses the current system value.
     */
    if (backdropMode === "system") {
      configuration = {
        ...configuration,

        scene: {
          ...configuration.scene,
          backdrop: defaultBackdrop(systemTheme.matches),
        },
      };
    }

    incomingProblem = null;

    replaceConfiguration(configuration);
    resetEditorDrafts();

    scheduleRender();
  }

  function bindEvents(): void {
    const { signal } = listeners;

    paletteResultsSection.addEventListener(
      "palette-take-request",
      (event) => {
        const request = eventDetail<PaletteTakeRequest>(event);

        try {
          const current = store.getSnapshot().configuration;

          /*
           * Validate and prepare independent data before committing.
           * The source is the displayed applied snapshot.
           */
          const next = takePaletteColor(
            current,
            request.snapshot,
            request.colorId,
            request.state,
          );

          /*
           * Explicitly replace only color-editor drafts.
           * Do not disconnect text/geometry editors or reset fonts.
           */
          nodes.sceneEditor.replaceColorScenario({
            scene: next.scene,
            backdropMode: "custom",
            systemBackdrop: defaultBackdrop(systemTheme.matches),
            textPolicy: next.textPolicy,
            labels: locale.editors.scene,
          });

          backdropMode = "custom";

          replaceConfiguration(next);

          paletteTransferContext = {
            sceneKey: JSON.stringify({
              scene: next.scene,
              textPolicy: next.textPolicy,
            }),

            modelsKey: experimentModelsKey(request.snapshot.configuration),
          };

          paletteTransferFailed = false;

          scheduleRender();

          /*
           * Explicit user navigation.
           * No animated scrolling, so reduced-motion needs no
           * special alternate animation path.
           */
          nodes.sampleHeading.focus({
            preventScroll: true,
          });

          nodes.sampleHeading.scrollIntoView({
            behavior: "instant",
            block: "start",
          });
        } catch (error) {
          paletteTransferFailed = true;
          scheduleRender();

          console.error("Taking palette color for sample failed:", error);
        }
      },
      { signal },
    );

    required<HTMLElement>("#palette-settings").addEventListener(
      "palette-settings-draft-change",
      () => {
        /*
         * Read the controller's typed data boundary.
         * Do not reconstruct palette data from DOM fields.
         */
        paletteApplication.setDefinition(paletteSettings.definition);
      },
      { signal },
    );

    nodes.textEditor.addEventListener(
      "local-font-load-request",
      (event) => {
        const detail = eventDetail<LocalFontLoadRequest>(event);

        void fonts.loadLocal(detail.file, detail.options).catch((error) => {
          /*
           * Loader failures are represented in controller state.
           * A rejected application callback is an application error.
           */
          console.error("Applying local font failed:", error);
        });
      },
      { signal },
    );

    nodes.textEditor.addEventListener(
      "google-font-load-request",
      (event) => {
        const request = eventDetail<GoogleFontRequest>(event);

        void fonts.loadGoogle(request).catch((error) => {
          console.error("Applying Google font failed:", error);
        });
      },
      { signal },
    );

    nodes.textEditor.addEventListener(
      "google-font-cancel",
      () => {
        fonts.cancelPending();
      },
      { signal },
    );

    nodes.textEditor.addEventListener(
      "local-font-cancel",
      () => {
        fonts.cancelPending();
      },
      { signal },
    );

    nodes.textEditor.addEventListener(
      "font-source-select",
      () => {
        /*
         * Any explicit source-selection action invalidates
         * a pending request from the previous editing context.
         *
         * The currently connected resource remains until another
         * accepted source is applied and reconciled.
         */
        fonts.cancelPending();
      },
      { signal },
    );

    nodes.textEditor.addEventListener(
      "typography-reset",
      () => {
        fonts.reset();
      },
      { signal },
    );

    nodes.openProject.addEventListener(
      "click",
      () => {
        if (
          pendingConfirmation !== null ||
          incoming.getSnapshot().status !== "idle"
        ) {
          incomingProblem = "sessionActive";
          scheduleRender();
          return;
        }

        /*
         * Allow selecting the same file again after a previous
         * failed import or a dismissed confirmation.
         */
        nodes.projectFile.value = "";
        nodes.projectFile.click();
      },
      { signal },
    );

    nodes.projectFile.addEventListener(
      "change",
      () => {
        const file = nodes.projectFile.files?.[0];

        /*
         * Keep the File reference, then clear the input.
         * Cancelling the picker leaves the experiment unchanged.
         */
        nodes.projectFile.value = "";

        if (file) {
          void openProjectFile(file);
        }
      },
      { signal },
    );

    nodes.language.addEventListener(
      "click",
      () => preferences.toggleLanguage(),
      { signal },
    );

    nodes.theme.addEventListener("click", () => preferences.toggleTheme(), {
      signal,
    });

    nodes.sceneEditor.addEventListener(
      "scene-change",
      (event) => {
        const detail = eventDetail<SceneChangeDetail>(event);
        const { configuration } = store.getSnapshot();

        backdropMode = detail.backdropMode;

        replaceConfiguration({
          ...configuration,
          scene: detail.scene,
          textPolicy: detail.textPolicy,
        });
      },
      { signal },
    );

    nodes.geometryEditor.addEventListener(
      "geometry-change",
      (event) => {
        const detail = eventDetail<GeometryChangeDetail>(event);
        const { configuration } = store.getSnapshot();

        replaceConfiguration({
          ...configuration,

          presentation: {
            ...configuration.presentation,

            geometry: {
              ...configuration.presentation.geometry,
              [detail.kind]: detail.geometry,
            },
          },
        });
      },
      { signal },
    );

    nodes.textEditor.addEventListener(
      "sample-text-change",
      (event) => {
        const { data } = eventDetail<TextChangeDetail>(event);
        const { configuration } = store.getSnapshot();

        replaceConfiguration({
          ...configuration,

          presentation: {
            ...configuration.presentation,
            content: data.content,
            typography: data.typography,
            customLabel: data.customLabel,
            customText: data.customText,
          },
        });
      },
      { signal },
    );

    nodes.textEditor.addEventListener(
      "sample-content-restore",
      () => {
        /*
         * Explicit scoped reset:
         * replace both text drafts, preserve typography drafts.
         *
         * The editor emits sample-text-change for accepted changes.
         * It also revalidates even when accepted content already
         * equals the locale defaults.
         */
        nodes.textEditor.resetContent(locale.defaultContent);
      },
      { signal },
    );

    nodes.modelEditor.addEventListener(
      "model-change",
      (event) => {
        const detail = eventDetail<ModelChangeDetail>(event);
        const { configuration } = store.getSnapshot();

        replaceConfiguration({
          ...configuration,
          current: detail.current,
        });
      },
      { signal },
    );

    nodes.modelEditor.addEventListener(
      "model-action",
      (event) => {
        const { action } = eventDetail<{
          action: ModelAction;
        }>(event);

        switch (action) {
          case "pin":
          case "replace-pinned":
            store.pinCurrent();
            break;

          case "restore-pinned":
            store.restorePinned();
            break;

          case "remove-pinned":
            store.removePinned();
            break;
        }
      },
      { signal },
    );

    document.addEventListener(
      "editor-validity-change",
      (event) => {
        const detail = eventDetail<EditorValidityDetail>(event);

        if (detail.editor === "geometry" && detail.kind) {
          validity.geometry[detail.kind] = detail.valid;
        } else if (detail.editor !== "geometry") {
          validity[detail.editor] = detail.valid;
        }

        scheduleRender();
      },
      { signal },
    );

    nodes.kind.addEventListener(
      "change",
      () => {
        const kind = nodes.kind.value as SampleKind;
        assertSampleKind(kind);

        const { configuration } = store.getSnapshot();

        replaceConfiguration({
          ...configuration,

          presentation: {
            ...configuration.presentation,
            kind,
          },
        });
      },
      { signal },
    );

    nodes.state.addEventListener(
      "change",
      () => {
        const state = nodes.state.value as State;

        if (!["default", "hover", "active"].includes(state)) return;

        const { configuration } = store.getSnapshot();

        replaceConfiguration({
          ...configuration,

          viewing: {
            ...configuration.viewing,
            state,
          },
        });
      },
      { signal },
    );

    nodes.interactive.addEventListener(
      "change",
      () => {
        const { configuration } = store.getSnapshot();

        replaceConfiguration({
          ...configuration,

          viewing: {
            ...configuration.viewing,
            interactiveStates: nodes.interactive.checked,
          },
        });
      },
      { signal },
    );

    nodes.share.addEventListener(
      "click",
      () => {
        if (!draftsValid()) return;

        nodes.shareDialog.openFor(
          store.getSnapshot().configuration,
          window.location.href,
          nodes.share,
        );
      },
      { signal },
    );

    nodes.codeExport.addEventListener(
      "export-artifact-change",
      (event) => {
        const { artifactKey } = eventDetail<{
          artifactKey: string | null;
        }>(event);

        activeArtifactKey = artifactKey;

        if (verification && verification.artifactKey !== artifactKey) {
          verificationController?.abort();
          verificationController = null;
          verification = null;
        }
      },
      { signal },
    );

    nodes.codeExport.addEventListener(
      "export-verification-request",
      (event) => {
        void startVerification(eventDetail<ExportVerificationRequest>(event));
      },
      { signal },
    );

    nodes.returnPrevious.addEventListener(
      "click",
      () => {
        void returnToPrevious();
      },
      { signal },
    );

    nodes.keepIncoming.addEventListener(
      "click",
      () => {
        incoming.keepCurrent();

        previousBackdropMode = null;
        incomingProblem = null;

        scheduleRender();
      },
      { signal },
    );

    const systemChanged = (): void => {
      preferences.updateSystem({
        theme: systemTheme.matches ? "dark" : "light",
        languages: systemLanguages(),
      });

      if (backdropMode === "system") {
        const { configuration } = store.getSnapshot();

        replaceConfiguration({
          ...configuration,

          scene: {
            ...configuration.scene,
            backdrop: defaultBackdrop(systemTheme.matches),
          },
        });
      }
    };

    systemTheme.addEventListener("change", systemChanged, { signal });
    window.addEventListener("languagechange", systemChanged, { signal });

    forcedColors.addEventListener(
      "change",
      () => {
        verificationController?.abort();
        verificationController = null;
        verification = null;
        scheduleRender();
      },
      { signal },
    );

    window.addEventListener(
      "hashchange",
      () => {
        void offerLink();
      },
      { signal },
    );
  }

  bindEvents();

  const unsubscribeStore = store.subscribe(scheduleRender);

  const unsubscribePreferences = preferences.subscribe((next) => {
    const previousLocale = locale;
    locale = getLocale(next.language);

    /*
     * Theme-only changes do not replace text.
     * A later explicit language change updates only
     * content still marked as standard.
     */
    if (previousLocale !== locale) {
      const { configuration } = store.getSnapshot();

      store.replace({
        ...configuration,

        presentation: {
          ...configuration.presentation,

          content: {
            label: configuration.presentation.customLabel
              ? configuration.presentation.content.label
              : locale.defaultContent.label,

            text: configuration.presentation.customText
              ? configuration.presentation.content.text
              : locale.defaultContent.text,
          },
        },
      });
    }

    scheduleRender();
  });

  render();

  /*
   * Opening is offered only after the initial accepted
   * configuration and localized UI exist.
   */
  void offerLink().catch((error) => {
    incomingProblem = "invalidLink";
    console.error("Incoming experiment failed:", error);
    scheduleRender();
  });

  return {
    dispose() {
      if (disposed) return;
      disposed = true;

      if (frame !== null) {
        cancelAnimationFrame(frame);
        frame = null;
      }

      confirmationSequence++;
      fileReadSequence++;

      verificationController?.abort();
      listeners.abort();

      for (const view of Object.values(noticeViews)) {
        view.dispose();
      }
      paletteApplication.dispose();
      paletteSettings.dispose();

      fonts.dispose();
      disclosureStatus.dispose();

      unsubscribeStore();
      unsubscribePreferences();

      confirmation.dispose();
      nodes.shareDialog.dispose();

      nodes.sceneEditor.dispose();
      nodes.geometryEditor.dispose();
      nodes.textEditor.dispose();
      nodes.modelEditor.dispose();
      nodes.codeExport.dispose();

      /*
       * The comparison releases its sample views and listeners
       * in disconnectedCallback().
       */
      nodes.comparison.remove();
    },
  };
}
