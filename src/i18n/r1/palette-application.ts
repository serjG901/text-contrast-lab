import type { Language } from "../../app/preferences/preferences";

import type { PaletteApplicationLabels } from "../../app/palette/palette-application";

import { getLocale } from "./index";

import { paletteExportLabels } from "./palette-export";

import { paletteDynamicExportLabels } from "./palette-dynamic-export";

export function paletteApplicationLabels(
  language: Language,
): PaletteApplicationLabels {
  const comparison = getLocale(language).application.comparison;

  const exportLabels = paletteExportLabels(language);

  const dynamicExportLabels = paletteDynamicExportLabels(language);

  if (language === "ru") {
    return {
      apply: "Применить палитру",
      cancel: "Отменить расчёт",

      empty: "Примените палитру, чтобы получить результаты.",

      invalidDrafts:
        "Для применения нужен корректный непустой источник палитры и корректные настройки эксперимента.",

      forcedColors:
        "В режиме принудительных цветов новый расчёт палитры недоступен. Прежний результат, если он есть, сохранён.",

      running: "Рассчитываем палитру: {completed} из {total}.",

      completedWithUnavailable:
        "Недоступных результатов: {count}. Каждый результат — сочетание цвета, модели и состояния. Подробности показаны у образцов.",

      cancelled:
        "Новый расчёт отменён. Прежний результат, если он есть, сохранён.",

      evaluationFailed:
        "Не удалось рассчитать палитру. Прежний результат, если он есть, сохранён.",

      tooManyColors:
        "Набор превышает предел 6000 цветов, включая опорные. Увеличьте шаг генерации или уменьшите пользовательскую палитру.",

      invalidPalette: "Параметры или строки палитры не прошли проверку.",

      preparationFailed: "Не удалось подготовить палитру к расчёту.",

      snapshotShown: "Показан применённый снимок.",

      sourceChanged: "Источник палитры изменён.",

      colorConditionsChanged:
        "Цветовые условия изменены; для обновления нужен новый расчёт.",

      presentationChanged:
        "Тип образца, текст или оформление отличаются от показанных. Для их обновления примените палитру.",

      invalidCurrentDrafts:
        "Есть ошибочный или пустой черновик. Новое применение недоступно.",

      snapshotScope:
        "Применение фиксирует цвета и условия эксперимента, включая текст и оформление. Каждая строка использует свой default-фон вместо фона ручного образца. Настройки просмотра результатов не запускают новый расчёт.",

      export: exportLabels,
      dynamicExport: dynamicExportLabels,

      results: {
        region: "Сравнение применённой палитры",

        state: "Состояние просмотра",
        interactive: "Hover/active при взаимодействии",

        query: "Поиск по имени, id, записи или пути токена",
        difference: "Показать",

        all: "Все цвета",
        branch: "Различия ветви",
        foreground: "Различия краски текста",
        unavailable: "Недоступные результаты",

        pageSize: "Цветов на странице",

        heightMode: "Высота области просмотра",
        automaticHeight: "Автоматически",
        manualHeight: "Вручную",
        heightPixels: "Максимальная высота, px",

        invalidHeight:
          "Введите высоту от 200 до 2000 px. Сохраняется последняя принятая высота.",

        previous: "Назад",
        next: "Далее",

        range:
          "{from}–{to} из {filtered} после фильтра; всего {total}. Страница {page} из {pages}.",

        statistics:
          "Всего цветов: {total}; опорных: {references}. Различия ветви: {branch}; краски текста: {foreground}; неполные строки: {incomplete}.",

        noMatches: "По выбранным условиям цветов нет.",

        statisticsScope:
          "Статистика охватывает всю применённую палитру в выбранном состоянии и основана на пакетном CSS-расчёте. Расхождения видимых образцов показаны отдельно. Это не полная проверка доступности.",

        row: {
          comparison,
          unnamed: "Без имени",
          sourceColor: "Исходная запись",
          tokenPath: "Путь исходного токена",
          reference: "Опорный цвет",
          takeForSample: "Взять для образца",
        },
      },
    };
  }

  return {
    apply: "Apply palette",
    cancel: "Cancel calculation",

    empty: "Apply a palette to obtain results.",

    invalidDrafts:
      "Applying requires a valid non-empty palette source and valid experiment settings.",

    forcedColors:
      "A new palette calculation is unavailable in forced-colors mode. Any previous result is retained.",

    running: "Calculating palette: {completed} of {total}.",

    completedWithUnavailable:
      "Unavailable results: {count}. Each result is a combination of a color, model and state. Details are shown beside the samples.",

    cancelled:
      "The new calculation was cancelled. Any previous result is retained.",

    evaluationFailed:
      "Could not calculate the palette. Any previous result is retained.",

    tooManyColors:
      "The set exceeds the 6000-color limit, including reference colors. Increase generation steps or reduce the custom palette.",

    invalidPalette: "Palette parameters or entries did not pass validation.",

    preparationFailed: "Could not prepare the palette for calculation.",

    snapshotShown: "The applied snapshot is shown.",

    sourceChanged: "The palette source has changed.",

    colorConditionsChanged:
      "Color conditions have changed; a new calculation is required to update the results.",

    presentationChanged:
      "The sample type, text or appearance differs from what is shown. Apply the palette to update it.",

    invalidCurrentDrafts:
      "A draft is invalid or empty. A new Apply action is unavailable.",

    snapshotScope:
      "Apply captures colors and experiment conditions, including text and appearance. Each row supplies its own default background instead of the single sample's background. Result viewing controls do not start a new calculation.",

    export: exportLabels,
    dynamicExport: dynamicExportLabels,

    results: {
      region: "Applied palette comparison",

      state: "Viewing state",
      interactive: "Hover/active on interaction",

      query: "Search by name, id, notation or token path",
      difference: "Show",

      all: "All colors",
      branch: "Branch differences",
      foreground: "Text paint differences",
      unavailable: "Unavailable results",

      pageSize: "Colors per page",

      heightMode: "Viewport height",
      automaticHeight: "Automatic",
      manualHeight: "Manual",
      heightPixels: "Maximum height, px",

      invalidHeight:
        "Enter a height between 200 and 2000 px. The last accepted height is retained.",

      previous: "Previous",
      next: "Next",

      range:
        "{from}–{to} of {filtered} after filtering; {total} total. Page {page} of {pages}.",

      statistics:
        "Total colors: {total}; reference colors: {references}. Branch differences: {branch}; text paint differences: {foreground}; incomplete rows: {incomplete}.",

      noMatches: "No colors match the selected conditions.",

      statisticsScope:
        "Statistics cover the complete applied palette in the selected state and use batch CSS results. Visible sample mismatches are shown separately. This is not a complete accessibility assessment.",

      row: {
        comparison,
        unnamed: "Unnamed",
        sourceColor: "Original notation",
        tokenPath: "Original token path",
        reference: "Reference color",
        takeForSample: "Use for sample",
      },
    },
  };
}
