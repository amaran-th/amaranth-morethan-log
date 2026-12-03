import { CONFIG } from "site.config"
import { TPost } from "src/types"
import { buildAlternateLinks, postLang, postPath } from "src/libs/i18n"
import { findAlternates } from "src/libs/i18n/translations"
import { filterPosts } from "src/libs/utils/notion/filterPosts"

const escapeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

// One <url> per listed post in either language. Posts that have both versions
// name each other with xhtml:link hreflang entries.
export function buildPostUrlEntries(posts: TPost[]): string[] {
  const listed = [...filterPosts(posts, { lang: "ko" }), ...filterPosts(posts, { lang: "en" })].filter(
    (post) => post.slug.trim() !== ""
  )
  return listed.map((post) => {
    const loc = `${CONFIG.link}${postPath(postLang(post), post.slug)}`
    const lastmod = new Date(post.date?.start_date || post.createdTime).toISOString()
    const links = buildAlternateLinks(findAlternates(posts, post))
      .map((l) => `<xhtml:link rel="alternate" hreflang="${l.hreflang}" href="${escapeXml(l.href)}"/>`)
      .join("")
    return `<url><loc>${escapeXml(loc)}</loc><lastmod>${lastmod}</lastmod>${links}</url>`
  })
}
