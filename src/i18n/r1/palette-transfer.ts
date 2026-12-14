import type { Language } from "../../app/preferences/preferences";

export interface PaletteTransferLabels {
  readonly modelDifference: string;
  readonly failed: string;
}

const ru: PaletteTransferLabels = {
  modelDifference:
    "В образце используются текущие модели и краски, а в палитре — сохранённые при её применении. Поэтому цвет текста в образце может отличаться от показанного в палитре.",

  failed:
    "Не удалось завершить перенос цветового сценария. Проверьте текущие настройки образца.",
};

const en: PaletteTransferLabels = {
  modelDifference:
    "The sample uses the current models and paints, while the palette uses those saved when it was applied. Text colors in the sample may therefore differ from those shown in the palette.",

  failed:
    "Could not complete the color scenario transfer. Check the current sample settings.",
};

export function paletteTransferLabels(
  language: Language,
): PaletteTransferLabels {
  return language === "ru" ? ru : en;
}
