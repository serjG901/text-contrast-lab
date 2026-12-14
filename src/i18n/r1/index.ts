import type { Language } from "../../app/preferences/preferences";

import type { ApplicationLabels } from "./application-labels";

import type { DefaultSampleContent, EditorLabels } from "./editor-labels";

import { ruDefaultContent, ruEditorLabels } from "./ru-editors";

import { enDefaultContent, enEditorLabels } from "./en-editors";

import { ruApplicationLabels } from "./ru-application";

import { enApplicationLabels } from "./en-application";

export interface Locale {
  readonly editors: EditorLabels;
  readonly application: ApplicationLabels;
  readonly defaultContent: DefaultSampleContent;
}

const ru: Locale = {
  editors: ruEditorLabels,
  application: ruApplicationLabels,
  defaultContent: ruDefaultContent,
};

const en: Locale = {
  editors: enEditorLabels,
  application: enApplicationLabels,
  defaultContent: enDefaultContent,
};

export function getLocale(language: Language): Locale {
  return language === "ru" ? ru : en;
}
