import type { StatusPresentation, StatusTone } from "../../ui/status/status";

import type { Language } from "../../app/preferences/preferences";

import type { FontResourceState } from "../../app/fonts/font-controller";

import type { FontChoice } from "../../domain/typography/typography";

import type { GoogleFontPickerLabels } from "../../components/google-font-picker/google-font-picker";

export const ruGoogleFontPicker: GoogleFontPickerLabels = {
  heading: "Google Fonts",

  family: "Название семейства",
  weight: "Загрузить насыщенность",

  requestNotice:
    "По нажатию «Загрузить с Google и применить» браузер обратится к fonts.googleapis.com и может загрузить файлы с fonts.gstatic.com. До этого действия запросы не выполняются.",

  metadataHint:
    "Укажи одно семейство, например Open Sans, и целую насыщенность от 100 до 900. Доступность конкретного начертания зависит от семейства. Загружается нормальное начертание.",

  cancellationHint:
    "Отмена предотвращает применение незавершённой загрузки, но не гарантирует отмены уже отправленных запросов или удаления браузерного кеша.",

  load: "Загрузить с Google и применить",
  cancel: "Отменить загрузку",

  invalidFamily: "Укажи название одного семейства, без URL и CSS-разметки.",

  invalidWeight: "Насыщенность запроса должна быть целым числом от 100 до 900.",
};

export const enGoogleFontPicker: GoogleFontPickerLabels = {
  heading: "Google Fonts",

  family: "Family name",
  weight: "Weight to load",

  requestNotice:
    "Clicking “Load from Google and apply” contacts fonts.googleapis.com and may download files from fonts.gstatic.com. No requests are made before this action.",

  metadataHint:
    "Specify one family, such as Open Sans, and an integer weight from 100 to 900. Availability of a particular weight depends on the family. Normal style is requested.",

  cancellationHint:
    "Cancelling prevents an unfinished load from being applied, but does not guarantee cancellation of requests already sent or removal from the browser cache.",

  load: "Load from Google and apply",
  cancel: "Cancel loading",

  invalidFamily: "Enter one family name, not a URL or CSS declaration.",

  invalidWeight: "The requested weight must be an integer from 100 to 900.",
};

interface FontMessages {
  readonly local: string;
  readonly google: string;
}

function failureMessage(language: Language, code: string): string {
  const messages: Record<string, readonly [string, string]> = {
    unsupported: [
      "Браузер не поддерживает необходимый API загрузки шрифтов.",
      "The required font-loading API is unavailable.",
    ],

    "empty-file": ["Выбран пустой файл.", "The selected file is empty."],

    "too-large": [
      "Файл превышает лимит 10 МиБ.",
      "The file exceeds the 10 MiB limit.",
    ],

    "unsupported-file": [
      "Формат файла не поддерживается.",
      "The file format is unsupported.",
    ],

    "invalid-weight": [
      "Некорректная насыщенность или её диапазон.",
      "The weight or weight range is invalid.",
    ],

    "invalid-family": [
      "Некорректное название семейства.",
      "The family name is invalid.",
    ],

    "stylesheet-failed": [
      "Не удалось загрузить стили Google Fonts. Проверь название, подключение и блокировщики.",
      "The Google Fonts stylesheet could not load. Check the family name, connection and blockers.",
    ],

    "font-failed": [
      "Браузер не смог загрузить запрошенное начертание.",
      "The browser could not load the requested font face.",
    ],

    timeout: ["Время ожидания загрузки истекло.", "Font loading timed out."],

    "load-failed": [
      "Не удалось декодировать или зарегистрировать шрифт.",
      "The font could not be decoded or registered.",
    ],
  };

  return (
    messages[code]?.[language === "ru" ? 0 : 1] ??
    (language === "ru"
      ? "Не удалось загрузить шрифт."
      : "The font could not be loaded.")
  );
}

export function fontResourceMessages(
  language: Language,
  choice: FontChoice,
  state: FontResourceState,
  connected: boolean,
  sampleWeight: number,
): FontMessages {
  const ru = language === "ru";

  function forSource(source: "local" | "google"): string {
    if (state.loading === source) {
      return ru
        ? "Шрифт загружается. Принятый источник пока остаётся прежним."
        : "Loading the font. The accepted font source remains unchanged.";
    }

    if (state.error?.source === source) {
      return (
        failureMessage(language, state.error.code) +
        (ru
          ? " Последняя успешно применённая типографика сохранена."
          : " The last successfully applied typography was retained.")
      );
    }

    if (state.cancelled === source) {
      return ru
        ? "Загрузка отменена. Последний применённый источник сохранён."
        : "Loading cancelled. The last applied source was retained.";
    }

    if (source === "local" && choice.kind === "local") {
      const { description } = choice;

      if (!connected) {
        return ru
          ? `Файл «${description.fileName}» не подключён. Выбери и загрузи его повторно. Сейчас используется ${choice.fallback}.`
          : `“${description.fileName}” is not connected. Select and load it again. Currently using ${choice.fallback}.`;
      }

      const range =
        typeof description.weight === "number"
          ? [description.weight, description.weight]
          : description.weight;

      const outside = sampleWeight < range[0] || sampleWeight > range[1];

      const base = ru
        ? `Подключён файл «${description.fileName}». Наличие всех символов не гарантируется.`
        : `“${description.fileName}” is connected. Availability of every character is not guaranteed.`;

      return (
        base +
        (outside
          ? ru
            ? ` Насыщенность образца ${sampleWeight} находится вне указанной насыщенности файла; браузер может подобрать или синтезировать начертание.`
            : ` Sample weight ${sampleWeight} is outside the supplied file range; the browser may substitute or synthesize a face.`
          : "")
      );
    }

    if (source === "google" && choice.kind === "google") {
      const { family, requestedWeight } = choice.description;

      if (!connected) {
        return ru
          ? `Для эксперимента указан ${family}, ${requestedWeight}. Ресурс не подключён. Для внешней загрузки нажми кнопку ниже. Сейчас используется ${choice.fallback}.`
          : `The experiment requests ${family}, ${requestedWeight}. The resource is not connected. Use the button below to load it externally. Currently using ${choice.fallback}.`;
      }

      const base = ru
        ? `Подключён ${family}, запрос ${requestedWeight}. Проверена загрузка для контрольного текста, не для всех символов.`
        : `${family}, requested weight ${requestedWeight}, is connected. Loading was checked for control text, not every character.`;

      return (
        base +
        (sampleWeight !== requestedWeight
          ? ru
            ? ` У образца насыщенность ${sampleWeight}. Другой вес автоматически не загружается; укажи его в запросе и загрузи явно.`
            : ` The sample uses weight ${sampleWeight}. Another weight is not downloaded automatically; request and load it explicitly.`
          : "")
      );
    }

    return source === "google"
      ? ru
        ? "Выбор Google Fonts не запускает сеть. Новый источник применяется после явной успешной загрузки."
        : "Selecting Google Fonts makes no network request. A new source is applied after explicit successful loading."
      : ru
        ? "Выбор локального файла сам по себе не меняет гарнитуру. Она применяется после успешной загрузки."
        : "Selecting a local file alone does not change the family. It is applied after successful loading.";
  }

  return {
    local: forSource("local"),
    google: forSource("google"),
  };
}

export interface FontResourcePresentations {
  readonly local: StatusPresentation;
  readonly google: StatusPresentation;
}

/**
 * Determines presentation from structured resource state.
 * Never infers tone from translated message contents.
 */
function resourceTone(
  source: "local" | "google",
  choice: FontChoice,
  state: FontResourceState,
  connected: boolean,
  sampleWeight: number,
): StatusTone {
  if (state.loading === source) {
    return "loading";
  }

  if (state.error?.source === source) {
    return "error";
  }

  if (state.cancelled === source) {
    return "neutral";
  }

  if (source === "local" && choice.kind === "local") {
    if (!connected) return "warning";

    const weight = choice.description.weight;

    const minimum = typeof weight === "number" ? weight : weight[0];

    const maximum = typeof weight === "number" ? weight : weight[1];

    return sampleWeight < minimum || sampleWeight > maximum
      ? "warning"
      : "success";
  }

  if (source === "google" && choice.kind === "google") {
    if (!connected) return "warning";

    return sampleWeight !== choice.description.requestedWeight
      ? "warning"
      : "success";
  }

  return "neutral";
}

export function fontResourceStatuses(
  language: Language,
  choice: FontChoice,
  state: FontResourceState,
  connected: boolean,
  sampleWeight: number,
): FontResourcePresentations {
  const messages = fontResourceMessages(
    language,
    choice,
    state,
    connected,
    sampleWeight,
  );

  return {
    local: {
      tone: resourceTone("local", choice, state, connected, sampleWeight),

      message: messages.local,
    },

    google: {
      tone: resourceTone("google", choice, state, connected, sampleWeight),

      message: messages.google,
    },
  };
}
