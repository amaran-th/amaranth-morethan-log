import type { TPost } from "src/types"
import { postLang } from "./index"

export type TAlternates = { ko: string; en?: string }

const VISIBLE = ["Public", "PublicOnDetail"]
const normalizeId = (id?: string) => (id ?? "").replace(/-/g, "").toLowerCase()
const isVisible = (post: TPost) => VISIBLE.includes(post.status?.[0])

export function findSource(posts: TPost[], enPost: TPost): TPost | undefined {
  const target = normalizeId(enPost.sourceId)
  if (!target) return undefined
  return posts.find((p) => postLang(p) === "ko" && normalizeId(p.id) === target)
}

const findTranslation = (posts: TPost[], koPost: TPost) =>
  posts.find(
    (p) => postLang(p) === "en" && isVisible(p) && normalizeId(p.sourceId) === normalizeId(koPost.id)
  )

// The other-language versions of a post, by slug. A translation counts only
// once it is visible; an English post without a visible source has none.
export function findAlternates(posts: TPost[], post: TPost): TAlternates | null {
  if (postLang(post) === "ko") {
    const en = findTranslation(posts, post)
    return en ? { ko: post.slug, en: en.slug } : { ko: post.slug }
  }
  const source = findSource(posts, post)
  if (!source || !isVisible(source)) return null
  return { ko: source.slug, en: post.slug }
}
