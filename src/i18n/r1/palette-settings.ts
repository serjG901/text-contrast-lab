import type { Language } from "../../app/preferences/preferences";

import type { PaletteSettingsLabels } from "../../app/palette/palette-controller";

import { enDtcgImporter, ruDtcgImporter } from "./dtcg-importer";

const ru: PaletteSettingsLabels = {
  heading: "Палитра",

  description:
    "Подготовьте набор фонов генератором или составьте пользовательскую " +
    "палитру вручную и импортом цветовых токенов. " +
    "Переключение источника сохраняет его настройки и черновики.",

  stageNotice:
    "Настройки и импорт изменяют черновик. Расчёт выполняется по кнопке «Применить палитру». Экспорт использует показанную применённую палитру, а не последующие изменения образца.",

  source: "Источник палитры",
  generatorSource: "Генератор HSL / RGB",
  customSource: "Пользовательская палитра",

  importHeading: "Импорт цветовых токенов DTCG 2025.10",

  resetGenerator: "Сбросить настройки генератора",
  clearCustom: "Очистить палитру",

  clearFailed:
    "Не удалось завершить действие очистки. Проверьте текущее состояние палитры перед повторной попыткой.",

  clearConfirmation: {
    heading: "Очистить пользовательскую палитру?",

    description:
      "Все текущие строки будут удалены, включая незавершённые " +
      "и ошибочные черновики.",

    warning: "Отменить очистку после подтверждения будет нельзя.",

    note:
      "Настройки генератора, выбранный файл и отчёт импорта сохранятся. " +
      "Быстрая проверка одного цвета не изменится.",

    accept: "Очистить палитру",
    cancel: "Отмена",
  },

  generator: {
    source: "Тип генератора",
    hsl: "HSL",
    rgb: "RGB",

    hueStep: "Шаг оттенка, градусы",
    lightnessStep: "Шаг светлоты HSL, %",
    saturation: "Насыщенность HSL, %",
    channelStep: "Шаг каналов RGB по шкале 0–255",

    opacity: "Непрозрачность, %",
    references: "Добавить опорные цвета",

    referencesHint:
      "Чёрный, серый #808080 и белый добавляются как служебные образцы " +
      "с непрозрачностью генератора. " +
      "#808080 — середина числовой шкалы, не половина относительной яркости.",

    generationHint:
      "Редактирование меняет только настройки. " +
      "Набор цветов не создаётся заново при каждом вводе.",

    invalidNumber:
      "Проверьте отмеченные поля: число должно находиться " +
      "в указанном диапазоне. Шаги генерации должны быть целыми.",

    sizeHint:
      "Предел палитры — 6000 цветов, включая опорные. " +
      "Допустимый диапазон отдельного поля не гарантирует, " +
      "что весь набор поместится в этот предел.",
  },

  custom: {
    add: "Добавить цвет",
    remove: "Удалить",
    name: "Имя",

    empty:
      "Пользовательская палитра пуста. Добавьте цвет вручную " +
      "или импортируйте цветовые токены.",

    unnamed: "Без имени",

    colorError: "Исправьте цвет.",

    invalidName: "Имя должно содержать не более 100 символов.",

    limitReached: "Достигнут предел 6000 цветов.",

    individualAlpha:
      "У каждого цвета своя непрозрачность. " +
      "Общий множитель alpha не применяется.",

    colorField: {
      title: "Цвет фона",
      picker: "Палитра выбора цвета",
      hex: "HEX",
      coordinates: "Координаты sRGB, 0–1",
      alpha: "Непрозрачность, %",

      invalidHex: "Введите HEX из 3, 4, 6 или 8 шестнадцатеричных цифр.",

      invalidChannel: "Каждый канал должен быть конечным числом от 0 до 1.",

      invalidAlpha: "Непрозрачность должна быть числом от 0 до 100.",

      opaqueRequired: "Требуется непрозрачный цвет.",

      pickerHint:
        "Палитра выбора и показанный HEX используют 8-битные каналы. " +
        "Точные координаты сохраняются, пока вы явно " +
        "не измените цвет через палитру или HEX.",

      serialized: "Принятое значение:",
    },
  },

  importer: ruDtcgImporter,
};

const en: PaletteSettingsLabels = {
  heading: "Palette",

  description:
    "Prepare backgrounds with a generator, or build a custom palette " +
    "manually and by importing color tokens. " +
    "Switching sources preserves their settings and drafts.",

  stageNotice:
    "Settings and import change the draft. Calculation starts with Apply palette. Export uses the displayed applied palette, not subsequent sample changes.",

  source: "Palette source",
  generatorSource: "HSL / RGB generator",
  customSource: "Custom palette",

  importHeading: "Import DTCG 2025.10 color tokens",

  resetGenerator: "Reset generator settings",
  clearCustom: "Clear palette",

  clearFailed:
    "Could not complete the clear action. Check the current palette before trying again.",

  clearConfirmation: {
    heading: "Clear the custom palette?",

    description:
      "All current rows will be removed, including unfinished " +
      "and invalid drafts.",

    warning: "This action cannot be undone after confirmation.",

    note:
      "Generator settings, the selected file and the import report " +
      "will be retained. The single-color quick check will not change.",

    accept: "Clear palette",
    cancel: "Cancel",
  },

  generator: {
    source: "Generator type",
    hsl: "HSL",
    rgb: "RGB",

    hueStep: "Hue step, degrees",
    lightnessStep: "HSL lightness step, %",
    saturation: "HSL saturation, %",
    channelStep: "RGB channel step on the 0–255 scale",

    opacity: "Opacity, %",
    references: "Add reference colors",

    referencesHint:
      "Black, #808080 gray and white are added as reference samples " +
      "with the generator's opacity. " +
      "#808080 is the numerical scale midpoint, not half the relative luminance.",

    generationHint:
      "Editing changes settings only. " +
      "The color list is not regenerated on every input.",

    invalidNumber:
      "Check the marked fields: each number must be within " +
      "its specified range. Generation steps must be integers.",

    sizeHint:
      "The palette limit is 6000 colors, including reference samples. " +
      "A valid individual field does not guarantee that the complete " +
      "set will fit within this limit.",
  },

  custom: {
    add: "Add color",
    remove: "Remove",
    name: "Name",

    empty:
      "The custom palette is empty. Add a color manually " +
      "or import color tokens.",

    unnamed: "Unnamed",

    colorError: "Correct the color.",

    invalidName: "The name must contain no more than 100 characters.",

    limitReached: "The 6000-color limit has been reached.",

    individualAlpha:
      "Each color has its own opacity. " +
      "No global alpha multiplier is applied.",

    colorField: {
      title: "Background color",
      picker: "Color picker",
      hex: "HEX",
      coordinates: "sRGB coordinates, 0–1",
      alpha: "Opacity, %",

      invalidHex: "Enter HEX using 3, 4, 6 or 8 hexadecimal digits.",

      invalidChannel: "Each channel must be a finite number between 0 and 1.",

      invalidAlpha: "Opacity must be a number between 0 and 100.",

      opaqueRequired: "An opaque color is required.",

      pickerHint:
        "The color picker and displayed HEX use 8-bit channels. " +
        "Precise coordinates are retained until you explicitly " +
        "edit the color using the picker or HEX.",

      serialized: "Accepted value:",
    },
  },

  importer: enDtcgImporter,
};

export function paletteSettingsLabels(
  language: Language,
): PaletteSettingsLabels {
  return language === "ru" ? ru : en;
}
