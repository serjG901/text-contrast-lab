import type { Language } from "../../app/preferences/preferences";

import type { PaletteDynamicExportLabels } from "../../components/palette-export/palette-dynamic-export";

import { paletteExportLabels } from "./palette-export";

import { paletteSettingsLabels } from "./palette-settings";

export function paletteDynamicExportLabels(
  language: Language,
): PaletteDynamicExportLabels {
  const shared = paletteExportLabels(language);

  const colorField = paletteSettingsLabels(language).custom.colorField;

  if (language === "ru") {
    return {
      scope:
        "Правило использует модель, краски и условия применённой палитры. Последующие изменения образца не включаются.",

      source: shared.source,
      native: shared.native,
      current: shared.current,
      pinned: shared.pinned,

      format: "Формат",
      classFormat: "CSS-класс",
      functionsFormat: "CSS-функции · экспериментально",

      classScope:
        "Класс содержит цветовой сценарий выбранной строки: фон с alpha, подложку, состояния и выбор текста. Геометрия и типографика не включены.",

      functionsScope:
        "Функции принимают фон, alpha и подложку аргументами. Модель, краски и правила состояний встроены. Выбранная строка задаёт аргументы примера и проверки.",

      functionsWarning:
        "Экспериментальный формат. Проверьте настоящий артефакт в целевом браузере. Проверка выбранной строки не доказывает работу на всех аргументах.",

      fallbackHint:
        "Запасная краска класса для браузера без необходимой поддержки. Она не гарантирует контраст и не воспроизводит весь сценарий состояний.",

      invalidFallback:
        "Исправьте запасную краску. Показанный ранее код класса недоступен до исправления.",

      prepare: "Подготовить правило",
      verify: "Проверить CSS",

      generationFailed: "Не удалось подготовить динамическое правило.",

      inputErrors: {
        "invalid-options": "Некорректные параметры динамического экспорта.",

        "source-unavailable": "Выбранного источника нет в применённой палитре.",

        "invalid-columns": "Некорректный список колонок применённой палитры.",

        "unknown-color": "Выбранной строки нет в применённой палитре.",
      },

      notVerified: "Артефакт ещё не проверен в этом окружении.",

      verificationRunning: "Проверяем экспортированный CSS…",

      verificationFailed:
        "Не удалось завершить проверку CSS. Сгенерированный код сохранён.",

      verificationUnavailable:
        "Проверка недоступна в режиме принудительных цветов.",

      verificationCompleted:
        "Проверок: {total}; совпало: {matches}; расхождений: {differs}; недоступно: {unavailable}.",

      verificationScope:
        "Проверяются три состояния выбранной строки в отдельном документе. Сравнение использует общий CSS-генератор и не является независимым доказательством математики, читаемости или доступности.",

      picker: {
        summary: "Строка для правила, примера и проверки",
        search: "Поиск по имени, id, записи или пути",

        selected: "Выбрано",
        unnamed: "Без имени",
        reference: "Опорный цвет",

        choose: "Выбрать",
        chosen: "Выбрано",
        noMatches: "Подходящих строк нет.",

        previous: "Назад",
        next: "Далее",

        range: "{from}–{to} из {filtered} после поиска; всего {total}.",
      },

      fallback: {
        ...colorField,
        title: "Запасная краска текста",
      },

      artifact: shared.artifact,
    };
  }

  return {
    scope:
      "The rule uses the model, paints and conditions of the applied palette. Later sample changes are not included.",

    source: shared.source,
    native: shared.native,
    current: shared.current,
    pinned: shared.pinned,

    format: "Format",
    classFormat: "CSS class",
    functionsFormat: "CSS functions · experimental",

    classScope:
      "The class contains the selected row's color scenario: background alpha, backdrop, states and text selection. Geometry and typography are not included.",

    functionsScope:
      "Functions accept a background, alpha and backdrop as arguments. The model, paints and state rules are embedded. The selected row supplies example and verification arguments.",

    functionsWarning:
      "Experimental format. Verify the actual artifact in the target browser. Checking the selected row does not establish support for every argument.",

    fallbackHint:
      "Fallback text paint for browsers without the required support. It does not guarantee contrast or reproduce the complete state scenario.",

    invalidFallback:
      "Correct the fallback paint. Previously generated class code is unavailable until the draft is corrected.",

    prepare: "Prepare rule",
    verify: "Verify CSS",

    generationFailed: "Could not prepare the dynamic rule.",

    inputErrors: {
      "invalid-options": "Invalid dynamic export options.",

      "source-unavailable":
        "The selected source is absent from the applied palette.",

      "invalid-columns": "Invalid applied-palette column list.",

      "unknown-color": "The selected row is absent from the applied palette.",
    },

    notVerified: "The artifact has not been verified in this environment.",

    verificationRunning: "Verifying the exported CSS…",

    verificationFailed:
      "Could not complete CSS verification. The generated code is retained.",

    verificationUnavailable:
      "Verification is unavailable in forced-colors mode.",

    verificationCompleted:
      "Checks: {total}; matches: {matches}; differences: {differs}; unavailable: {unavailable}.",

    verificationScope:
      "The selected row's three states are checked in a separate document. The comparison uses the shared CSS compiler and is not independent proof of mathematics, readability or accessibility.",

    picker: {
      summary: "Row for the rule, example and verification",
      search: "Search by name, id, notation or path",

      selected: "Selected",
      unnamed: "Unnamed",
      reference: "Reference color",

      choose: "Select",
      chosen: "Selected",
      noMatches: "No matching rows.",

      previous: "Previous",
      next: "Next",

      range: "{from}–{to} of {filtered} after search; {total} total.",
    },

    fallback: {
      ...colorField,
      title: "Fallback text paint",
    },

    artifact: shared.artifact,
  };
}
