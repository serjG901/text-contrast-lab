import type { Language } from "../../app/preferences/preferences";

import type { PaletteExportLabels } from "../../components/palette-export";

const ru: PaletteExportLabels = {
  summary: "Использовать применённую палитру",

  purpose: "Назначение",
  fixedPurpose: "Готовые значения",
  dynamicPurpose: "Динамическое правило",

  scope:
    "Используются цвета и настройки применённой палитры. Последующие изменения образца не включаются.",

  fixedValues:
    "Экспортируется полный выбранный набор независимо от поиска и страницы. Изменение фона или подложки в проекте не пересчитывает готовые краски текста. Прозрачность фонов сохраняется.",

  privacy:
    "JSON значений и соответствий содержит имена и исходные пути токенов. Проверьте содержимое перед передачей.",

  keysResetNotice:
    "Новое применение палитры сбросит явные экспортные ключи. Изменение настроек экспорта потребует повторной подготовки файла.",

  source: "Источник",
  native: "Нативная · contrast-color()",
  current: "Настраиваемая",
  pinned: "Закреплённая",

  content: "Содержимое",
  textOnly: "Только краски текста",
  backgroundsAndText: "Фоны и краски текста",

  format: "Формат",
  css: "CSS-переменные",
  json: "JSON значений",

  includeReferences: "Включить опорные цвета",

  prepare: "Подготовить экспорт",
  preparePartial: "Исключить перечисленные строки и подготовить CSS",

  preparing: "Подготавливаем экспорт…",
  namingFailed:
    "Не удалось назначить экспортные имена. Проверьте список ошибок.",
  unexpectedError:
    "Не удалось подготовить экспорт. Применённая палитра не изменена.",

  partialRequired:
    "Строк с недоступными состояниями: {count}. Для частичного CSS нужно явно согласиться с исключением этих строк целиком.",

  noCompleteRows:
    "Полных строк нет. CSS не создан. JSON может сохранить строки с явными статусами недоступности.",

  excludedSummary: "Исключаемые строки и недоступные состояния",
  diagnosticsSummary: "Ошибки экспортных имён",

  previous: "Назад",
  next: "Далее",
  range: "{from}–{to} из {total}",

  namingErrors: {
    "too-many-entries": "Превышен предел числа экспортируемых строк.",
    "invalid-entry": "Некорректные данные строки.",
    "duplicate-color-id": "Повторяется внутренний id строки.",
    "duplicate-ordinal": "Повторяется исходный номер строки.",
    "invalid-export-key": "Некорректный явный экспортный ключ.",
    "duplicate-export-key":
      "Явный экспортный ключ используется несколькими строками.",
    "duplicate-path":
      "Несколько строк используют один исходный путь. Назначьте явный ключ, чтобы устранить неоднозначность.",
    "name-collision":
      "Совпали окончательные CSS-имена. Назначьте разные экспортные ключи.",
    "digest-unavailable":
      "SHA-256 недоступен в этом окружении. Другой алгоритм не подставляется.",
    "digest-failed": "Не удалось вычислить SHA-256 для экспортного имени.",
  },

  preparationErrors: {
    "invalid-options": "Некорректные параметры экспорта.",
    "source-unavailable": "Выбранного источника нет в применённой палитре.",
    "invalid-columns": "Некорректный список колонок применённого результата.",
    "unknown-export-key": "Ключ относится к отсутствующей строке.",
    "empty-export": "Нет строк для экспорта с выбранными параметрами.",
    "missing-state":
      "В применённом результате отсутствует необходимая колонка или состояние.",
    "invalid-state-identity":
      "Состояние результата не соответствует условиям расчёта.",
  },

  keys: {
    summary: "Экспортные ключи",
    hint: "Без переопределения используются исходный путь или номер строки. Явный ключ: 1–128 латинских букв, цифр, точек, дефисов и подчёркиваний; первый символ — буква или цифра. Ключи чувствительны к регистру.",

    unnamed: "Без имени",
    tokenPath: "Исходный путь",

    key: "Явный экспортный ключ",
    automatic: "Автоматически",
    automaticPlaceholder: "Автоматическое имя",

    invalidKey: "Исправьте экспортный ключ согласно указанным правилам.",
    duplicateKey: "Этот ключ используется несколькими строками.",

    previous: "Назад",
    next: "Далее",
    range: "{from}–{to} из {total}. Страница {page} из {pages}.",
  },

  artifact: {
    code: "Подготовленный экспорт",
    example: "Пример подключения CSS",

    copy: "Копировать код",
    download: "Скачать файл",
    downloadMapping: "Скачать JSON соответствий",

    copied: "Код скопирован.",
    manualCopy: "Буфер обмена недоступен. Код выделен — нажмите Ctrl/Cmd+C.",
    downloadFailed:
      "Не удалось начать скачивание. Код можно скопировать вручную.",

    mapping: {
      hint: "Соответствия связывают переменные с исходными цветами. JSON содержит эти связи и условия расчёта.",

      summary: "Соответствие экспортных имён",
      excludedSummary: "Исключённые строки",
      jsonSummary: "JSON соответствий",

      unnamed: "Без имени",
      tokenPath: "Исходный путь",
      exportKey: "Явный экспортный ключ",
      unavailableStates: "Недоступные состояния",

      previous: "Назад",
      next: "Далее",
      range: "{from}–{to} из {total}",

      defaultState: "Default",
      hoverState: "Hover",
      activeState: "Active",
    },
  },
};

const en: PaletteExportLabels = {
  summary: "Use the applied palette",

  purpose: "Purpose",
  fixedPurpose: "Fixed values",
  dynamicPurpose: "Dynamic rule",

  scope:
    "Uses the colors and settings of the applied palette. Later sample changes are not included.",

  fixedValues:
    "Exports the complete selected set regardless of search or pagination. Changing a background or backdrop in your project does not recalculate fixed text paints. Background alpha is preserved.",

  privacy:
    "Values and mapping JSON contain names and original token paths. Review the contents before sharing.",

  keysResetNotice:
    "Applying the palette again will reset explicit export keys. Changing export settings requires preparing the file again.",

  source: "Source",
  native: "Native · contrast-color()",
  current: "Configurable",
  pinned: "Pinned",

  content: "Content",
  textOnly: "Text paints only",
  backgroundsAndText: "Backgrounds and text paints",

  format: "Format",
  css: "CSS custom properties",
  json: "Values JSON",

  includeReferences: "Include reference colors",

  prepare: "Prepare export",
  preparePartial: "Exclude the listed rows and prepare CSS",

  preparing: "Preparing export…",
  namingFailed: "Could not assign export names. Check the error list.",
  unexpectedError:
    "Could not prepare the export. The applied palette has not been changed.",

  partialRequired:
    "Rows with unavailable states: {count}. Partial CSS requires explicit permission to exclude these entire rows.",

  noCompleteRows:
    "No complete rows are available. CSS was not created. JSON can retain rows with explicit unavailable statuses.",

  excludedSummary: "Excluded rows and unavailable states",
  diagnosticsSummary: "Export naming errors",

  previous: "Previous",
  next: "Next",
  range: "{from}–{to} of {total}",

  namingErrors: {
    "too-many-entries": "The export row limit was exceeded.",
    "invalid-entry": "Invalid row data.",
    "duplicate-color-id": "A local row id is duplicated.",
    "duplicate-ordinal": "An original row ordinal is duplicated.",
    "invalid-export-key": "Invalid explicit export key.",
    "duplicate-export-key": "Several rows use the same explicit export key.",
    "duplicate-path":
      "Several rows use the same source path. Assign an explicit key to resolve the ambiguity.",
    "name-collision": "Final CSS names collide. Assign different export keys.",
    "digest-unavailable":
      "SHA-256 is unavailable in this environment. No alternate algorithm is substituted.",
    "digest-failed": "Could not calculate SHA-256 for an export name.",
  },

  preparationErrors: {
    "invalid-options": "Invalid export options.",
    "source-unavailable":
      "The selected source is absent from the applied palette.",
    "invalid-columns": "Invalid applied-result column list.",
    "unknown-export-key": "An export key refers to an absent row.",
    "empty-export": "No rows are selected for export.",
    "missing-state":
      "A required column or state is absent from the applied result.",
    "invalid-state-identity":
      "A result state does not match the calculation conditions.",
  },

  keys: {
    summary: "Export keys",
    hint: "Without an override, the source path or row ordinal is used. An explicit key contains 1–128 ASCII letters, digits, periods, hyphens or underscores, starting with a letter or digit. Keys are case-sensitive.",

    unnamed: "Unnamed",
    tokenPath: "Source path",

    key: "Explicit export key",
    automatic: "Automatic",
    automaticPlaceholder: "Automatic name",

    invalidKey: "Correct the export key using the specified rules.",
    duplicateKey: "Several rows use this key.",

    previous: "Previous",
    next: "Next",
    range: "{from}–{to} of {total}. Page {page} of {pages}.",
  },

  artifact: {
    code: "Prepared export",
    example: "CSS usage example",

    copy: "Copy code",
    download: "Download file",
    downloadMapping: "Download mapping JSON",

    copied: "Code copied.",
    manualCopy:
      "Clipboard unavailable. The code is selected — press Ctrl/Cmd+C.",
    downloadFailed:
      "Could not start the download. You can copy the code manually.",

    mapping: {
      hint: "The mapping links variables to their source colors. Its JSON contains these links and the calculation conditions.",

      summary: "Export name mapping",
      excludedSummary: "Excluded rows",
      jsonSummary: "Mapping JSON",

      unnamed: "Unnamed",
      tokenPath: "Source path",
      exportKey: "Explicit export key",
      unavailableStates: "Unavailable states",

      previous: "Previous",
      next: "Next",
      range: "{from}–{to} of {total}",

      defaultState: "Default",
      hoverState: "Hover",
      activeState: "Active",
    },
  },
};

export function paletteExportLabels(language: Language): PaletteExportLabels {
  return language === "ru" ? ru : en;
}
