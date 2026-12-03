import { CONFIG } from "site.config"
import { queryKey } from "src/constants/queryKey"
import type { TAlternates } from "./translations"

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
    englishHomeTitle: "English posts",
    englishHomeDescription: "Development notes translated from Korean",
    koreanHome: "Korean home",
  },
}

export const t = (lang: Lang, key: I18nKey): string => DICTIONARY[lang][key]

export const postLang = (post: { lang?: string[] }): Lang =>
  post.lang?.[0] === "en" ? "en" : "ko"

export const postPath = (lang: Lang, slug: string): string =>
  lang === "en" ? `/en/${encodeURIComponent(slug)}` : `/${encodeURIComponent(slug)}`

// Search and the activity calendar read every listed post of one language.
export const searchIndexUrl = (lang: Lang): string => (lang === "en" ? "/api/search-index?lang=en" : "/api/search-index")

const PROFILE_EN = { role: "Developer", bio: "Doing my best for a day with no regrets" }

export const profileText = (lang: Lang): { role: string; bio: string } =>
  lang === "en" ? PROFILE_EN : { role: CONFIG.profile.role, bio: CONFIG.profile.bio }

export const dateLocale = (lang: Lang): string => (lang === "en" ? "en-US" : CONFIG.lang)

// A Korean and an English post may share a slug, so the cached post is keyed by
// language as well.
export const postQueryKey = (lang: Lang, slug: string) =>
  queryKey.post(lang === "en" ? `en/${slug}` : slug)

export type AlternateLink = { hreflang: string; href: string }

// hreflang links for a post. Only posts that actually have both versions get
// them; x-default points at the Korean original.
export function buildAlternateLinks(alternates: TAlternates | null | undefined): AlternateLink[] {
  if (!alternates?.en) return []
  const ko = `${CONFIG.link}${postPath("ko", alternates.ko)}`
  return [
    { hreflang: "ko", href: ko },
    { hreflang: "en", href: `${CONFIG.link}${postPath("en", alternates.en)}` },
    { hreflang: "x-default", href: ko },
  ]
}
