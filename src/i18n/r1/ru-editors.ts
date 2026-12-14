import { ruLocalFontPicker } from "./local-font";

import type { ColorFieldLabels } from "../../ui/color-field/color-field";

import type { DefaultSampleContent, EditorLabels } from "./editor-labels";

import { ruGoogleFontPicker } from "./font-resources";

function colorField(title: string): ColorFieldLabels {
  return {
    title,
    picker: "Выбрать цвет",
    hex: "HEX",
    coordinates: "Координаты sRGB: 0–1",
    alpha: "Непрозрачность, %",

    invalidHex:
      "Нужен HEX из 3, 4, 6 или 8 цифр. В вариантах с alpha прозрачность задаётся последней.",
    invalidChannel: "Каждый канал sRGB должен быть числом от 0 до 1.",
    invalidAlpha: "Непрозрачность должна быть числом от 0 до 100%.",
    opaqueRequired: "Здесь требуется непрозрачный цвет.",

    pickerHint:
      "Колорпикер и HEX показывают ближайшее 8-битное представление. Точные координаты сохраняются до их изменения. HEX без alpha сохраняет отдельную настройку непрозрачности.",
    serialized: "Принятый цвет:",
  };
}

export const ruDefaultContent: DefaultSampleContent = {
  label: "Продукты",
  text: "Съешь ещё этих мягких французских булок. Aa 0123456789",
};

export const ruEditorLabels: EditorLabels = {
  scene: {
    backgroundSummary: "Фон и подложка",
    backdrop: "Подложка",

    system: "По системе",
    black: "Чёрная",
    white: "Белая",
    gray: "Серая",
    custom: "Собственная",

    systemNote:
      "Используется цвет системной схемы: белый или чёрный. Ручное переключение темы интерфейса не меняет подложку.",

    states: "Состояния и политика текста",
    hover: "Наведение · hover",
    active: "Нажатие · active",

    stateMode: "Фон состояния",
    useDefault: "Как в обычном состоянии",
    mix: "Смешивание с чёрным или белым",
    ownColor: "Собственный цвет",

    darker: "К чёрному",
    lighter: "К белому",

    mixHint:
      "От −50% до +50%, шаг ползунка — 10 процентных пунктов. Отрицательное значение смешивает исходный RGB с чёрным, положительное — с белым, в sRGB. Alpha сохраняется. Это не процент изменения воспринимаемой светлоты.",

    textPolicy: "Цвет текста в состояниях",

    preserveDefault: "Сохранять итоговый цвет из default",

    recalculate: "Пересчитывать для каждого состояния",

    policyHint:
      "При фиксации сохраняется вся итоговая краска текста. Метрики всё равно пересчитываются относительно фона выбранного состояния.",

    resetBackground: "Вернуть исходный фон",
    resetBackdrop: "Использовать системную подложку",
    resetStates: "Вернуть стандартные состояния",

    backgroundField: colorField("Фон образца"),
    backdropField: colorField("Собственная подложка"),
    hoverField: colorField("Фон hover"),
    activeField: colorField("Фон active"),
  },

  geometry: {
    summary: "Геометрия",
    restoreGeometry: "Вернуть стандартную геометрию",

    padding: "Внутренние отступы, px",
    linkedPadding: "Связать стороны при редактировании",

    top: "Сверху, px",
    right: "Справа, px",
    bottom: "Снизу, px",
    left: "Слева, px",

    radius: "Скругление, px",
    sceneWidth: "Ширина сцены, px",

    width: "Ширина компонента",
    contentWidth: "По содержимому",
    fillWidth: "На доступную ширину",

    shadow: "Внешняя тень",

    shadowNote:
      "Тень влияет на внешний вид, но не участвует в расчётах контраста. Внутренняя тень не поддерживается.",

    offsetX: "Смещение X, px",
    offsetY: "Смещение Y, px",
    blur: "Размытие, px",
    spread: "Распространение, px",

    invalidNumber: "Проверь числовые значения и диапазоны полей.",

    invalidShadowColor: "Исправь цвет внешней тени.",

    previousGeometryShown:
      "В образце пока используется последняя корректная геометрия.",

    shadowColor: colorField("Цвет внешней тени"),
  },

  text: {
    summary: "Текст и типографика",

    label: "Короткая подпись — до 32 символов",
    text: "Текст блока — до 512 символов",

    restoreLabel: "Вернуть стандартную подпись",
    restoreText: "Вернуть стандартный текст",
    restoreContent: "Вернуть стандартное содержимое",
    restoreTypography: "Вернуть стандартную типографику",

    font: "Семейство шрифта",

    systemUI: "Системный интерфейсный",
    sansSerif: "Без засечек · sans-serif",
    serif: "С засечками · serif",
    monospace: "Моноширинный · monospace",
    namedFont: "Указать имя гарнитуры",
    localFont: "Локальный файл",
    localFontPicker: ruLocalFontPicker,
    googleFont: "Google Fonts",
    googleFontPicker: ruGoogleFontPicker,

    familyName: "Имя гарнитуры",

    fontHint:
      "Именованная гарнитура должна быть доступна на устройстве. При её отсутствии или отсутствии нужных символов браузер использует подстановку. Этот режим не загружает шрифты из сети.",

    size: "Размер, CSS px",
    weight: "Насыщенность шрифта",
    weightHint:
      "Жирность начертания: font-weight от 100 до 900. Наличие конкретной насыщенности зависит от гарнитуры; браузер может использовать другое начертание или синтезировать его.",
    lineHeight: "Межстрочный интервал",
    alignment: "Выравнивание текста",
    alignStart: "По началу строки",
    alignCenter: "По центру",
    alignEnd: "По концу строки",

    invalidLabel: "В короткой подписи больше 32 пользовательских символов.",

    invalidText: "В тексте блока больше 512 пользовательских символов.",

    invalidTypography:
      "Проверь гарнитуру, размер 10–96 px, насыщенность 100–900 и межстрочный интервал 1–2.5.",

    segmenterUnavailable:
      "Браузер не предоставляет Intl.Segmenter для принятого способа подсчёта символов. Редактирование этого блока недоступно.",

    previousValuesShown:
      "Показаны последние принятые настройки текста и типографики.",
  },

  model: {
    red: "Вес R",
    green: "Вес G",
    blue: "Вес B",
    threshold: "Порог",
    exponent: "Степень γ",
    power: "Использовать степень",

    originalPreset: "Исходный пресет",
    resetPaints: "Вернуть белый и чёрный",

    paintsSummary: "Краски текста",

    paintsHint:
      "Модель выбирает светлую или тёмную ветвь, после чего используется соответствующая краска. Нативная колонка остаётся без изменений. Смягчение крайних цветов уменьшает контраст и не гарантирует большего комфорта.",

    pin: "Закрепить текущую модель",
    restorePinned: "Взять настройки закреплённой",
    replacePinned: "Заменить закреплённую текущей",
    removePinned: "Удалить закреплённую",

    /*
     * Existing contract key.
     * The visible description intentionally says "dark branch",
     * not "black", because paints are configurable.
     */
    blackCondition: "тёмная ветвь при S ≥",

    invalidModel:
      "Проверь параметры: веса 0–100 с положительной суммой, порог 0–1, степень 0.2–5. Точный ручной ввод разрешён независимо от шага стрелок.",

    invalidPaints: "Исправь непрозрачные краски текста.",

    previousValuesShown:
      "Показана последняя корректная конфигурация. Экспорт и закрепление текущего ввода недоступны до исправления.",

    lightPaint: colorField("Краска светлой ветви"),
    darkPaint: colorField("Краска тёмной ветви"),
  },
};
