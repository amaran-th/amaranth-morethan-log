import { CONFIG } from "site.config"

export type Lang = "ko" | "en"

export const I18N_KEYS = [
  "toc",
  "prev",
  "next",
  "adjacentNav",
  "readInKorean",
  "readInEnglish",
  "englishHomeTitle",
  "englishHomeDescription",
  "koreanHome",
] as const
export type I18nKey = (typeof I18N_KEYS)[number]

const DICTIONARY: Record<Lang, Record<I18nKey, string>> = {
  ko: {
    toc: "목차",
    prev: "이전 글",
    next: "다음 글",
    adjacentNav: "이전 글, 다음 글",
    readInKorean: "한국어",
    readInEnglish: "English",
    englishHomeTitle: CONFIG.blog.title,
    englishHomeDescription: "개발 기록",
    koreanHome: "한국어 홈",
  },
  en: {
    toc: "Contents",
    prev: "Previous",
    next: "Next",
    adjacentNav: "Previous and next posts",
    readInKorean: "한국어",
    readInEnglish: "English",
    englishHomeTitle: `${CONFIG.blog.title} (English)`,
    englishHomeDescription: "Development notes translated from Korean",
    koreanHome: "Korean home",
  },
}

export const t = (lang: Lang, key: I18nKey): string => DICTIONARY[lang][key]

export const postLang = (post: { lang?: string[] }): Lang =>
  post.lang?.[0] === "en" ? "en" : "ko"

export const postPath = (lang: Lang, slug: string): string =>
  lang === "en" ? `/en/${encodeURIComponent(slug)}` : `/${encodeURIComponent(slug)}`

export const dateLocale = (lang: Lang): string => (lang === "en" ? "en-US" : CONFIG.lang)
