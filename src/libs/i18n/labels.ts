import type { Lang } from "./index"
import EN from "./labels.json"

// English names for the tags, categories and series set in Notion. Only the
// name shown changes; urls and Notion keep the Korean name. The translate
// script adds a name the first time a post uses it (scripts/translate); a name
// missing here is shown as it is.
const names: Record<string, string> = EN

export const label = (lang: Lang, name: string): string => (lang === "en" ? names[name] ?? name : name)
