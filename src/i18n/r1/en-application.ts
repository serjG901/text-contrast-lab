import type { ApplicationLabels } from "./application-labels";

export const enApplicationLabels: ApplicationLabels = {
  page: {
    tagline:
      "Explore text color selection, compare models and export CSS for your project.",

    skip: "Skip to main content",
    preferences: "Interface preferences",

    switchToRussian: "Переключить интерфейс на русский",
    switchToEnglish: "Switch interface to English",

    switchToLight: "Use light theme",
    switchToDark: "Use dark theme",

    systemTheme: "System",
    manualTheme: "Manual",

    storageWarning:
      "Preferences work in this tab, but could not be saved in your browser.",

    sampleSettings: "Sample settings",
    sampleHeading: "Sample",

    sampleDescription:
      "Settings apply immediately to this sample. Use it to investigate one color before evaluating an entire palette.",

    modelSettings: "Model settings",

    modelDescription:
      "The configurable model selects a light or dark branch using weighted sRGB channels. The original preset is a starting point, not a universal recommendation.",

    sampleKind: "Sample type",
    block: "Text block",
    tag: "Tag",
    button: "Button",

    visibleState: "Displayed state",
    defaultState: "Default",
    hoverState: "Hover",
    activeState: "Active",

    interactiveStates: "Pointer and keyboard states",

    interactiveHint:
      "For buttons, hovering or pressing in the sample area synchronizes all columns. Information panels are outside that area. Use the selector to hold a state.",

    share: "Share experiment",
    openProject: "Open JSON",

    invalidDrafts:
      "Some input has not been accepted. The sample uses the last valid settings. Correct the fields before exporting or creating a link.",

    settingsError: "Contains errors",

    forcedColors:
      "Forced colors are active. Color evaluation and verification are unavailable because the browser may replace requested colors with system colors.",

    executionFailure:
      "The experiment could not be executed. Check sample messages and the browser console.",

    footer: "Siarhei Kryvadubski · Own code — MIT",

    scope:
      "Current scope: sRGB, one background with alpha over a known opaque backdrop, and opaque text.",

    transparencyNote:
      "For transparent backgrounds, text selection accounts for the backdrop. The tool does not discover that surface automatically from the page.",

    executionNote:
      "All samples use CSS. Metrics are calculated from computed colors. The WCAG 2 ratio evaluates the color pair but does not guarantee comfortable reading.",
  },

  comparison: {
    region: "Model comparison. Scroll horizontally if necessary.",

    native: "Native · contrast-color()",
    current: "Configurable",
    pinned: "Pinned",

    defaultState: "Default",
    hoverState: "Hover",
    activeState: "Active",

    lightBranch: "Light branch",
    darkBranch: "Dark branch",

    foreground: "Text",
    background: "Composite background",

    below: "below 4.5",
    above: "at least 4.5",

    selectedFromDefault:
      "The foreground is selected for default and retained across states.",

    selectedFromVisibleState:
      "The foreground is selected for the displayed state.",

    unsupported:
      "The required CSS scenario is unsupported. No JS simulation is used.",

    invalidResult:
      "CSS did not produce a valid result within the supported domain.",

    unparsed:
      "The browser returned a color serialization this tool cannot read yet.",

    outsideDomain:
      "The computed color is outside the supported domain or is transparent.",

    forcedColors: "The result is unavailable in forced-colors mode.",

    visibleMismatch:
      "The visible sample differs from controlled CSS execution. Text is hidden to avoid showing unrelated metrics.",

    notReady: "The sample is not ready for inspection.",

    sameBranch: "All models selected the same branch.",
    differentBranch: "Branch selections differ.",

    incomplete:
      "Comparison is incomplete: not every model produced a verified result.",
  },

  codeExport: {
    summary: "Use in your project",

    source: "Source",
    native: "Native model",
    current: "Current model",
    pinned: "Pinned model",

    format: "Format",
    classFormat: "CSS class",
    functionFormat: "CSS functions · experimental",

    scopeNote:
      "This export contains color rules. Geometry, typography and font files are not included.",

    backdropNote:
      "The specified backdrop must match the actual opaque surface below the component. Preview and export use a shared color-scenario generator.",

    fallbackNote:
      "The fallback does not guarantee contrast or reproduce every state when the required CSS is unsupported.",

    functionWarning:
      "@function support is limited and checked separately. Use matching background and text functions together. The usage example contains demonstration arguments.",

    copy: "Copy CSS",
    verify: "Verify export",
    code: "Exported CSS",

    copied: "CSS copied.",

    manualCopy:
      "Clipboard access is unavailable. Code selected — press Ctrl/Cmd+C.",

    invalidDraft: "Correct unaccepted settings to enable export.",

    generationError: "CSS could not be generated for this selection.",

    notVerified: "This export has not been checked in this browser.",

    verificationStale:
      "The export changed. Its previous verification no longer applies.",
  },

  shareDialog: {
    heading: "Share experiment",

    contentsNotice:
      "The link contains colors, a concrete backdrop, state rules, model parameters, geometry and sample text. The recipient's interface theme and language will not change.",

    privacyNotice:
      "The link is not encrypted. Do not include confidential names or text.",

    environmentNotice:
      "The experiment is recalculated in the recipient's browser. CSS support and calculations can differ between browsers. Appearance also depends on the display, available fonts and viewing conditions.",

    backdropNotice:
      "The backdrop is saved as a concrete color so the recipient's system theme does not change the composition. To restore a downloaded file, choose “Open JSON” in the sample section.",

    namedFontNotice:
      "The experiment uses an installed, local or external font family.",

    missingFontNotice:
      "Font files and permission for external loading are not transferred. A local file must be selected again; Google Fonts loads only after an explicit recipient action. A fallback is used until the resource is connected. A local filename is retained.",

    linkLabel: "Experiment link",
    copyLink: "Copy link",
    copied: "Link copied.",

    manualCopy:
      "Clipboard access is unavailable. Link selected — press Ctrl/Cmd+C.",

    downloadJSON: "Download JSON",
    downloadStarted: "JSON download requested.",

    tooLong:
      "The link exceeds the configured length limit. Download and share JSON instead. The recipient can restore it with “Open JSON”. Some services may also limit shorter links.",

    linkFailed:
      "The link could not be created. Try sharing the experiment as a JSON file.",

    projectFailed:
      "The portable experiment could not be prepared. Check the settings and format limits.",

    downloadFailed: "The JSON download could not be requested.",

    close: "Close",
  },

  verification: {
    running: "Checking the exported CSS…",
    completed: "Verification completed.",
    checks: "States",
    matches: "Matched",
    differs: "Different",
    unavailable: "Could not verify",

    forcedColors: "Verification is unavailable in forced-colors mode.",

    failed: "Export verification could not be completed.",

    scope:
      "Calls and states of the current scene were checked. This is not proof for every color, browser or condition, nor a readability assessment.",
  },

  incoming: {
    heading: "Open experiment?",
    description:
      "The current sample settings will be replaced. The last valid configuration will remain available for returning.",

    invalidDraftWarning:
      "Unaccepted field input will be replaced. Returning restores the last valid configuration, not invalid drafts.",

    environmentNotice:
      "Colors and parameters will be recalculated in this browser. Appearance may differ because of the browser, display and available fonts. Interface theme and language are retained.",

    accept: "Open experiment",
    dismiss: "Do not open",

    openedFromLink: "An experiment from a link is open.",
    openedFromFile: "An experiment from a file is open.",

    returnPrevious: "Return to previous",
    keepCurrent: "Continue with this experiment",

    returnHeading: "Return to the previous experiment?",

    returnWarning:
      "Current changes to the incoming experiment and unaccepted input will be replaced. Create a link or download JSON first if needed.",

    confirmReturn: "Return",
    cancelReturn: "Stay",

    invalidLink:
      "The experiment link could not be opened: data is damaged or does not match the format.",

    invalidFile:
      "The JSON could not be opened: the file is unavailable, damaged or does not match the experiment format. Current settings were retained.",
    unsupportedVersion:
      "This link or experiment format version is not supported yet.",

    tooLarge:
      "The link data exceeds the allowed size. Share the experiment as a JSON file.",

    sessionActive:
      "Return to previous work or explicitly continue with the experiment already open before opening another.",
  },
};
