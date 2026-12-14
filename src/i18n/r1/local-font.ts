import type { LocalFontPickerLabels } from "../../components/local-font-picker/local-font-picker";

export const ruLocalFontPicker: LocalFontPickerLabels = {
  heading: "Локальный файл шрифта",
  choose: "Выбрать файл",
  selected: "Выбран файл",
  noSelection: "Файл для загрузки не выбран.",

  variable: "Указать диапазон насыщенности вариативного шрифта",
  weight: "Насыщенность файла",
  minimumWeight: "Минимальная насыщенность",
  maximumWeight: "Максимальная насыщенность",

  metadataHint:
    "Укажи насыщенность статического файла или известный диапазон вариативного. Инструмент не извлекает эти сведения из файла. Поддерживается нормальное начертание.",

  privacyHint:
    "Файл используется в памяти вкладки и не отправляется на сервер. В ссылку и JSON сохраняется только его описание, включая имя файла. Поддерживаются WOFF, WOFF2, TTF и OTF до 10 МиБ.",

  load: "Загрузить и применить",
  cancel: "Отменить загрузку",

  invalidWeight:
    "Укажи насыщенность от 100 до 900. Начало диапазона не должно превышать конец.",

  tooLarge: "Выбери непустой файл размером не более 10 МиБ.",

  unsupportedFile: "Поддерживаются файлы WOFF, WOFF2, TTF и OTF.",
};

export const enLocalFontPicker: LocalFontPickerLabels = {
  heading: "Local font file",
  choose: "Choose file",
  selected: "Selected file",
  noSelection: "No file selected for loading.",

  variable: "Specify a variable font's weight range",
  weight: "File weight",
  minimumWeight: "Minimum weight",
  maximumWeight: "Maximum weight",

  metadataHint:
    "Specify a static file's weight or a known variable-font range. The tool does not extract this metadata from the file. Only normal style is supported.",

  privacyHint:
    "The file is used in this tab's memory and is not uploaded. Only its description, including the filename, is saved in links and JSON. WOFF, WOFF2, TTF and OTF files up to 10 MiB are supported.",

  load: "Load and apply",
  cancel: "Cancel loading",

  invalidWeight:
    "Specify weights from 100 to 900. The range minimum must not exceed its maximum.",

  tooLarge: "Choose a nonempty file no larger than 10 MiB.",

  unsupportedFile: "WOFF, WOFF2, TTF and OTF files are supported.",
};
