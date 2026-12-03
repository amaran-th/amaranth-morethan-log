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

type Run = { url: string | null; marks: string; content: string } | { equation: string }

// Notion splits text into items wherever any attribute changes, colors
// included. Colors are dropped here, so neighbouring items that now look the
// same are merged; otherwise "<b>a</b><b>b</b>" invites the model to merge the
// tags itself and the translation fails validation.
function runsOf(rt: RichText): Run[] {
  const runs: Run[] = []
  for (const item of rt ?? []) {
    if (item.type === "equation") {
      runs.push({ equation: item.equation.expression })
      continue
    }
    const url = (item.type === "text" ? item.text.link?.url : item.href) ?? null
    const marks = MARKS.filter(([name]) => item.annotations?.[name]).map(([, tag]) => tag).join(",")
    const content = item.type === "text" ? item.text.content : item.plain_text ?? ""
    const last = runs[runs.length - 1]
    if (last && "content" in last && last.url === url && last.marks === marks) last.content += content
    else runs.push({ url, marks, content })
  }
  return runs
}

export function toTagged(rt: RichText): Tagged {
  const links: string[] = []
  const equations: string[] = []
  let text = ""
  let openLink: string | null = null
  const closeLink = () => {
    if (openLink !== null) text += "</a>"
    openLink = null
  }
  for (const run of runsOf(rt)) {
    if ("equation" in run) {
      closeLink()
      text += `<eq id=${equations.length}/>`
      equations.push(run.equation)
      continue
    }
    if (run.url !== openLink) {
      closeLink()
      if (run.url) {
        text += `<a id=${links.length}>`
        links.push(run.url)
        openLink = run.url
      }
    }
    let piece = escape(run.content)
    for (const tag of run.marks.split(",").filter(Boolean).reverse()) piece = `<${tag}>${piece}</${tag}>`
    text += piece
  }
  closeLink()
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
