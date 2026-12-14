import type { DtcgImporterLabels } from "../../components/dtcg-importer/dtcg-importer";

export const ruDtcgImporter: DtcgImporterLabels = {
  file: "Файл цветовых токенов",
  choose: "Выбрать файл",
  selectedFile: "Выбран файл",
  noSelection: "Файл не выбран",
  read: "Подготовить предпросмотр",

  hint:
    "Ограниченный импорт цветового поднабора DTCG 2025.10. " +
    "Файл обрабатывается в этой вкладке и не отправляется серверу. " +
    "Поддерживаются числовые sRGB-цвета и ссылки между целыми токенами. " +
    "Другие пространства, none, JSON Pointer и расширение групп " +
    "не преобразуются автоматически. " +
    "Добавление и замена изменяют только черновик: " +
    "результаты палитры обновляются отдельным применением. " +
    "Полные пути токенов сохраняются как происхождение строк.",

  colors: "Принятые цвета",
  errors: "Ошибки",
  unsupported: "Неподдерживаемые возможности",

  previous: "Назад",
  next: "Далее",
  range: "{start}–{end} из {total}",

  skipped: "Пропущено нецветовых токенов: {count}.",

  partialConfirmation:
    "Импортировать только принятые цвета. Я понимаю, что записи " +
    "с ошибками и неподдерживаемыми возможностями не будут импортированы.",

  replaceConfirmation:
    "Заменить все текущие строки пользовательской палитры, " +
    "включая незавершённые и ошибочные черновики.",

  add: "Добавить",
  replace: "Заменить",

  selected: "Файл выбран. Подготовьте предпросмотр перед добавлением цветов.",

  reading: "Чтение и проверка файла…",

  reviewReady:
    "Предпросмотр подготовлен. Проверьте список перед добавлением или заменой.",

  reviewPartial:
    "Предпросмотр подготовлен с ограничениями. " +
    "Обнаружены ошибки или неподдерживаемые возможности. " +
    "Частичный импорт требует отдельного подтверждения.",

  noColors: "Принятых цветов нет. Текущая палитра не изменена.",

  aborted:
    "Обработка документа остановлена. Импорт этого отчёта недоступен. " +
    "Текущая палитра не изменена.",

  readError:
    "Не удалось подготовить предпросмотр файла. " +
    "Текущая палитра не изменена.",

  fileTooLarge:
    "Размер файла превышает предварительный предел чтения приложения. " +
    "Импортируйте меньший документ.",

  cancelled:
    "Незавершённая операция компонента отменена. " +
    "Перед повторным действием проверьте текущее состояние редактора.",

  applying: "Передача цветов в редактор…",

  added: "Цвета добавлены в черновик.",

  replaced: "Строки пользовательской палитры заменены.",

  noHandler: "Импорт не подключён к редактору. Действие не выполнено.",

  ownerErrors: {
    tooManyColors:
      "Цвета не добавлены: вместе с существующими строками " +
      "будет превышен предел 6000 цветов. " +
      "Уменьшите список или явно выберите замену.",

    invalidImport:
      "Принимаемый список цветов не прошёл проверку редактора. " +
      "Текущие строки не заменены.",

    importFailed:
      "Не удалось завершить передачу цветов в редактор. " +
      "Проверьте текущее состояние строк перед повторным действием.",
  },

  diagnostics: {
    "input-not-string": "Вместо текста передано значение другого типа.",
    "invalid-limits": "Некорректные ограничения импортёра.",
    "invalid-json": "Некорректный JSON.",
    "invalid-document-root": "Недопустимая структура корня документа.",

    "input-size-limit": "Превышен предел длины текста документа.",
    "depth-limit": "Превышен предел вложенности документа.",
    "node-limit": "Превышен предел числа JSON-значений.",
    "color-limit": "Превышен предел числа принимаемых цветов.",
    "reference-step-limit": "Превышен общий предел обработки ссылок.",
    "reference-depth-limit": "Превышен предел длины цепочки ссылок.",

    "invalid-group-entry": "Элемент группы должен быть объектом.",
    "mixed-token-and-group":
      "Объект одновременно содержит значение токена и дочерние элементы.",
    "invalid-name": "Недопустимое имя токена или группы.",
    "invalid-root-token": "$root должен содержать токен.",

    "invalid-type": "Некорректный или неизвестный тип токена.",
    "missing-token-type": "Не удалось определить тип токена.",

    "invalid-description": "$description должен быть строкой.",
    "invalid-extensions": "$extensions должен быть объектом.",
    "invalid-deprecated":
      "$deprecated должен быть логическим значением или строкой.",

    "unsupported-property": "Свойство не поддерживается импортёром.",
    "unsupported-group-extension":
      "Расширение групп через $extends не поддерживается.",
    "unsupported-json-pointer":
      "Ссылки JSON Pointer через $ref не поддерживаются.",
    "unsupported-color-space":
      "Цветовое пространство не поддерживается численным ядром. " +
      "Полная проверка его координат не выполнялась.",
    "unsupported-missing-component":
      "Отсутствующий компонент none не поддерживается численным ядром.",
    "unsupported-reference-target":
      "Цель ссылки использует неподдерживаемую возможность.",

    "invalid-reference": "Некорректная запись ссылки.",
    "invalid-reference-target": "Ссылка не указывает на целый токен.",
    "invalid-property-reference":
      "Ссылка в фигурных скобках недопустима для отдельного компонента.",
    "reference-not-found": "Цель ссылки не найдена.",
    "reference-cycle": "Обнаружена циклическая ссылка.",
    "reference-type-mismatch": "Явный тип алиаса несовместим с типом цели.",
    "reference-target-invalid": "Цель ссылки недопустима.",

    "invalid-color-value": "Цветовое значение должно быть объектом.",
    "missing-color-space": "Не указано colorSpace.",
    "invalid-color-space": "Некорректное или неизвестное colorSpace.",
    "missing-components": "Не указаны components.",
    "invalid-components": "Некорректный массив компонентов.",
    "invalid-component": "Некорректное значение компонента.",
    "component-out-of-range": "Компонент sRGB находится вне диапазона 0–1.",
    "invalid-alpha": "Alpha должна быть конечным числом от 0 до 1.",
    "invalid-hex": "Fallback hex должен иметь вид #RRGGBB, без alpha.",
  },
};

export const enDtcgImporter: DtcgImporterLabels = {
  file: "Color token file",
  choose: "Choose file",
  selectedFile: "Selected file",
  noSelection: "No file selected",
  read: "Prepare preview",

  hint:
    "Limited import of the DTCG 2025.10 color subset. " +
    "The file is processed in this tab and is not sent to a server. " +
    "Numeric sRGB colors and whole-token aliases are supported. " +
    "Other spaces, none, JSON Pointer and group extensions " +
    "are not converted automatically. " +
    "Add and Replace only change the draft: palette results " +
    "are updated by a separate Apply action. " +
    "Full token paths are retained as row provenance.",

  colors: "Accepted colors",
  errors: "Errors",
  unsupported: "Unsupported features",

  previous: "Previous",
  next: "Next",
  range: "{start}–{end} of {total}",

  skipped: "Skipped non-color tokens: {count}.",

  partialConfirmation:
    "Import accepted colors only. I understand that entries " +
    "with errors or unsupported features will not be imported.",

  replaceConfirmation:
    "Replace all current custom palette rows, " +
    "including unfinished and invalid drafts.",

  add: "Add",
  replace: "Replace",

  selected: "File selected. Prepare a preview before adding colors.",

  reading: "Reading and checking the file…",

  reviewReady:
    "Preview prepared. Review the list before adding or replacing colors.",

  reviewPartial:
    "Preview prepared with limitations. " +
    "Errors or unsupported features were found. " +
    "Partial import requires separate confirmation.",

  noColors:
    "No colors were accepted. The current palette has not been changed.",

  aborted:
    "Document processing was stopped. This report cannot be imported. " +
    "The current palette has not been changed.",

  readError:
    "Could not prepare the file preview. " +
    "The current palette has not been changed.",

  fileTooLarge:
    "The file exceeds the application's preliminary read-size limit. " +
    "Import a smaller document.",

  cancelled:
    "The component's unfinished operation was cancelled. " +
    "Check the current editor state before trying again.",

  applying: "Sending colors to the editor…",

  added: "Colors added to the draft.",

  replaced: "Custom palette rows replaced.",

  noHandler:
    "The importer is not connected to an editor. The action was not performed.",

  ownerErrors: {
    tooManyColors:
      "Colors were not added: the combined list would exceed " +
      "the 6000-color limit. Reduce the list or explicitly choose Replace.",

    invalidImport:
      "The incoming color list did not pass editor validation. " +
      "The current rows have not been replaced.",

    importFailed:
      "Could not complete the transfer to the editor. " +
      "Check the current rows before trying again.",
  },

  diagnostics: {
    "input-not-string": "The input is not text.",
    "invalid-limits": "Invalid importer limits.",
    "invalid-json": "Invalid JSON.",
    "invalid-document-root": "Invalid document root structure.",

    "input-size-limit": "The document text-length limit was exceeded.",
    "depth-limit": "The document nesting limit was exceeded.",
    "node-limit": "The JSON value-count limit was exceeded.",
    "color-limit": "The accepted-color limit was exceeded.",
    "reference-step-limit":
      "The total reference-processing limit was exceeded.",
    "reference-depth-limit": "The alias-chain length limit was exceeded.",

    "invalid-group-entry": "A group entry must be an object.",
    "mixed-token-and-group":
      "The object contains both a token value and child entries.",
    "invalid-name": "Invalid token or group name.",
    "invalid-root-token": "$root must contain a token.",

    "invalid-type": "Invalid or unknown token type.",
    "missing-token-type": "The token type could not be determined.",

    "invalid-description": "$description must be a string.",
    "invalid-extensions": "$extensions must be an object.",
    "invalid-deprecated": "$deprecated must be a boolean or a string.",

    "unsupported-property": "The importer does not support this property.",
    "unsupported-group-extension":
      "Group extension through $extends is not supported.",
    "unsupported-json-pointer":
      "JSON Pointer references through $ref are not supported.",
    "unsupported-color-space":
      "The numerical core does not support this color space. " +
      "Its coordinates have not been fully validated.",
    "unsupported-missing-component":
      "The numerical core does not support missing components represented by none.",
    "unsupported-reference-target":
      "The reference target uses an unsupported feature.",

    "invalid-reference": "Invalid reference syntax.",
    "invalid-reference-target":
      "The reference does not target a complete token.",
    "invalid-property-reference":
      "Curly brace references cannot be used for individual components.",
    "reference-not-found": "The reference target was not found.",
    "reference-cycle": "A circular reference was detected.",
    "reference-type-mismatch":
      "The alias's explicit type is incompatible with the target type.",
    "reference-target-invalid": "The reference target is invalid.",

    "invalid-color-value": "The color value must be an object.",
    "missing-color-space": "colorSpace is missing.",
    "invalid-color-space": "Invalid or unknown colorSpace.",
    "missing-components": "components are missing.",
    "invalid-components": "Invalid components array.",
    "invalid-component": "Invalid component value.",
    "component-out-of-range": "An sRGB component is outside the 0–1 range.",
    "invalid-alpha": "Alpha must be a finite number between 0 and 1.",
    "invalid-hex": "The hex fallback must use #RRGGBB notation without alpha.",
  },
};
