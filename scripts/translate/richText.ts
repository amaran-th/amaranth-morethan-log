// Notion rich text <-> a tagged string the model can translate without losing
// formatting. Bold, italic, strikethrough, underline and inline code become
// <b> <i> <s> <u> <code>; a link becomes <a id=N> with its URL kept aside; an
// inline equation becomes <eq id=N/>. Colors are dropped.

export type RichText = any[]
export type TagContext = { links: string[]; equations: string[] }
export type Tagged = TagContext & { text: string }

const MARKS = [
  ["bold", "b"],
  ["italic", "i"],
  ["strikethrough", "s"],
  ["underline", "u"],
  ["code", "code"],
] as const
type Mark = (typeof MARKS)[number][1]

// Notion rejects a rich text item whose content is over 2000 characters.
const MAX_CONTENT = 2000

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")

export function toTagged(rt: RichText): Tagged {
  const links: string[] = []
  const equations: string[] = []
  let text = ""
  for (const item of rt ?? []) {
    if (item.type === "equation") {
      text += `<eq id=${equations.length}/>`
      equations.push(item.equation.expression)
      continue
    }
    let piece = escape(item.type === "text" ? item.text.content : item.plain_text ?? "")
    for (const [name, tag] of [...MARKS].reverse()) {
      if (item.annotations?.[name]) piece = `<${tag}>${piece}</${tag}>`
    }
    const url = item.type === "text" ? item.text.link?.url : item.href
    if (url) {
      piece = `<a id=${links.length}>${piece}</a>`
      links.push(url)
    }
    text += piece
  }
  return { text, links, equations }
}

const TOKEN = /<(\/?)(b|i|s|u|code)>|<a id=(\d+)>|<\/a>|<eq id=(\d+)\/>|[^<]+|</g

export function fromTagged(text: string, ctx: Partial<TagContext>): RichText {
  const links = ctx.links ?? []
  const equations = ctx.equations ?? []
  const active = new Set<Mark>()
  let link: string | null = null
  const out: RichText = []

  const annotations = () => ({
    bold: active.has("b"),
    italic: active.has("i"),
    strikethrough: active.has("s"),
    underline: active.has("u"),
    code: active.has("code"),
    color: "default",
  })

  for (const m of text.matchAll(TOKEN)) {
    const [token, closing, mark, linkId, eqId] = m
    if (mark) {
      if (closing) active.delete(mark as Mark)
      else active.add(mark as Mark)
    } else if (linkId !== undefined) {
      link = links[Number(linkId)] ?? null
    } else if (token === "</a>") {
      link = null
    } else if (eqId !== undefined) {
      const expression = equations[Number(eqId)]
      if (expression !== undefined) out.push({ type: "equation", equation: { expression }, annotations: annotations() })
    } else {
      const content = unescape(token)
      for (let i = 0; i < content.length; i += MAX_CONTENT) {
        out.push({
          type: "text",
          text: { content: content.slice(i, i + MAX_CONTENT), link: link ? { url: link } : null },
          annotations: annotations(),
        })
      }
    }
  }
  return out
}

// The formatting tags in a string, independent of where they sit, so a
// translation can be checked for dropped or invented formatting.
export function tagSignature(text: string): string {
  return (text.match(/<\/?(?:b|i|s|u|code)>|<a id=\d+>|<\/a>|<eq id=\d+\/>/g) ?? []).sort().join("")
}
