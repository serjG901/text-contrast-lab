import { enLocalFontPicker } from "./local-font";

import type { ColorFieldLabels } from "../../ui/color-field/color-field";

import type { DefaultSampleContent, EditorLabels } from "./editor-labels";

import { enGoogleFontPicker } from "./font-resources";

function colorField(title: string): ColorFieldLabels {
  return {
    title,
    picker: "Choose color",
    hex: "HEX",
    coordinates: "sRGB coordinates: 0–1",
    alpha: "Opacity, %",

    invalidHex:
      "Enter a 3-, 4-, 6- or 8-digit HEX color. Alpha is the last component when present.",
    invalidChannel: "Each sRGB channel must be a number from 0 to 1.",
    invalidAlpha: "Opacity must be a number from 0 to 100%.",
    opaqueRequired: "An opaque color is required here.",

    pickerHint:
      "The color picker and HEX show the nearest 8-bit representation. Exact coordinates are preserved until edited. HEX without alpha retains the separate opacity setting.",
    serialized: "Accepted color:",
  };
}

export const enDefaultContent: DefaultSampleContent = {
  label: "Groceries",
  text: "The quick brown fox jumps over the lazy dog. Aa 0123456789",
};

export const enEditorLabels: EditorLabels = {
  scene: {
    backgroundSummary: "Background and backdrop",
    backdrop: "Backdrop",

    system: "System",
    black: "Black",
    white: "White",
    gray: "Gray",
    custom: "Custom",

    systemNote:
      "Uses white or black according to the system color scheme. Manually switching the interface theme does not change the backdrop.",

    states: "States and text policy",
    hover: "Hover",
    active: "Active",

    stateMode: "State background",
    useDefault: "Same as default",
    mix: "Mix with black or white",
    ownColor: "Custom color",

    darker: "Towards black",
    lighter: "Towards white",

    mixHint:
      "From −50% to +50%, in 10-percentage-point slider steps. Negative values mix the original RGB with black; positive values mix it with white, in sRGB. Alpha is preserved. This is not a percentage adjustment of perceptual lightness.",

    textPolicy: "Text color across states",

    preserveDefault: "Keep the final color selected for default",

    recalculate: "Recalculate for each state",

    policyHint:
      "Keeping the default color preserves the complete foreground paint. Metrics still use the background of the displayed state.",

    resetBackground: "Restore default background",
    resetBackdrop: "Use system backdrop",
    resetStates: "Restore default states",

    backgroundField: colorField("Sample background"),
    backdropField: colorField("Custom backdrop"),
    hoverField: colorField("Hover background"),
    activeField: colorField("Active background"),
  },

  geometry: {
    summary: "Geometry",
    restoreGeometry: "Restore default geometry",

    padding: "Padding, px",
    linkedPadding: "Link sides when editing",

    top: "Top, px",
    right: "Right, px",
    bottom: "Bottom, px",
    left: "Left, px",

    radius: "Corner radius, px",
    sceneWidth: "Scene width, px",

    width: "Component width",
    contentWidth: "Fit content",
    fillWidth: "Fill available width",

    shadow: "Outer shadow",

    shadowNote:
      "The shadow affects appearance but is excluded from contrast calculations. Inset shadows are not supported.",

    offsetX: "X offset, px",
    offsetY: "Y offset, px",
    blur: "Blur, px",
    spread: "Spread, px",

    invalidNumber: "Check the numerical values and allowed field ranges.",

    invalidShadowColor: "Correct the outer shadow color.",

    previousGeometryShown: "The sample still uses the last valid geometry.",

    shadowColor: colorField("Outer shadow color"),
  },

  text: {
    summary: "Text and typography",

    label: "Short label — up to 32 characters",
    text: "Block text — up to 512 characters",

    restoreLabel: "Restore default label",
    restoreText: "Restore default text",
    restoreContent: "Restore default content",
    restoreTypography: "Restore default typography",

    font: "Font family",

    systemUI: "System interface font",
    sansSerif: "Sans-serif",
    serif: "Serif",
    monospace: "Monospace",
    namedFont: "Specify a family name",
    localFont: "Local file",
    localFontPicker: enLocalFontPicker,
    googleFont: "Google Fonts",
    googleFontPicker: enGoogleFontPicker,

    familyName: "Family name",

    fontHint:
      "The named family must be available on the device. Missing fonts or characters may use fallback fonts. This mode does not download fonts from the network.",

    size: "Size, CSS px",
    weight: "Font weight",
    weightHint:
      "CSS font-weight from 100 to 900. Available weights depend on the family; the browser may select another face or synthesize the requested weight.",
    lineHeight: "Line height",
    alignment: "Text alignment",
    alignStart: "Start",
    alignCenter: "Center",
    alignEnd: "End",

    invalidLabel: "The short label exceeds 32 user-perceived characters.",

    invalidText: "The block text exceeds 512 user-perceived characters.",

    invalidTypography:
      "Check the family, size 10–96 px, weight 100–900 and line height 1–2.5.",

    segmenterUnavailable:
      "This browser does not provide Intl.Segmenter for the selected character-counting method. Editing this section is unavailable.",

    previousValuesShown:
      "The last accepted text and typography settings are shown.",
  },

  model: {
    red: "R weight",
    green: "G weight",
    blue: "B weight",
    threshold: "Threshold",
    exponent: "Exponent γ",
    power: "Enable exponent",

    originalPreset: "Original preset",
    resetPaints: "Restore white and black",

    paintsSummary: "Text paints",

    paintsHint:
      "The model selects a light or dark branch, then uses its configured paint. The native column remains unmodified. Softening extreme colors reduces contrast and does not guarantee greater comfort.",

    pin: "Pin current model",
    restorePinned: "Use pinned settings",
    replacePinned: "Replace pin with current model",
    removePinned: "Remove pinned model",

    blackCondition: "dark branch when S ≥",

    invalidModel:
      "Check the parameters: weights 0–100 with a positive sum, threshold 0–1, exponent 0.2–5. Precise manual input is allowed independently of spinner steps.",

    invalidPaints: "Correct the opaque text paints.",

    previousValuesShown:
      "The last valid configuration is shown. Export and pinning of the current input are unavailable until corrected.",

    lightPaint: colorField("Light-branch paint"),
    darkPaint: colorField("Dark-branch paint"),
  },
};
