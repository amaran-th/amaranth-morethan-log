import { test } from "node:test"
import assert from "node:assert/strict"
import { fromTagged, tagSignature, toTagged } from "./richText"

const txt = (content: string, ann: Record<string, boolean> = {}, url?: string) => ({
  type: "text",
  text: { content, link: url ? { url } : null },
  annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: "default", ...ann },
  plain_text: content,
  href: url ?? null,
})
const plain = (rt: any[]) => rt.map((r) => (r.type === "equation" ? `$${r.equation.expression}$` : r.text.content)).join("")
const shape = (rt: any[]) =>
  rt.map((r) => ({
    t: r.type === "equation" ? `$${r.equation.expression}$` : r.text.content,
    link: r.type === "text" ? r.text.link?.url ?? null : null,
    b: !!r.annotations?.bold,
    c: !!r.annotations?.code,
    i: !!r.annotations?.italic,
  }))

test("round trip keeps bold, code and link", () => {
  const rt = [txt("Use "), txt("Mockito", { bold: true }), txt(" with "), txt("@Mock", { code: true }), txt(" docs", {}, "https://site.mockito.org")]
  const tagged = toTagged(rt)
  assert.equal(tagged.text, "Use <b>Mockito</b> with <code>@Mock</code><a id=0> docs</a>")
  assert.deepEqual(shape(fromTagged(tagged.text, tagged)), shape(rt))
})

test("nested bold link round trips", () => {
  const rt = [txt("see "), txt("here", { bold: true }, "https://x.dev")]
  const tagged = toTagged(rt)
  assert.equal(tagged.text, "see <a id=0><b>here</b></a>")
  assert.deepEqual(shape(fromTagged(tagged.text, tagged)), shape(rt))
})

test("inline equation round trips", () => {
  const rt = [txt("area "), { type: "equation", equation: { expression: "\\pi r^2" }, annotations: {}, plain_text: "\\pi r^2" }]
  const tagged = toTagged(rt)
  assert.equal(tagged.text, "area <eq id=0/>")
  assert.equal(plain(fromTagged(tagged.text, tagged)), "area $\\pi r^2$")
})

test("angle brackets in text are escaped and restored", () => {
  const t = toTagged([txt("List<String> & Map")])
  assert.equal(t.text, "List&lt;String&gt; &amp; Map")
  assert.equal(plain(fromTagged(t.text, t)), "List<String> & Map")
})

test("translated text keeps link target by id", () => {
  const t = toTagged([txt("문서", {}, "https://docs.dev")])
  const out = fromTagged("<a id=0>docs</a>", t)
  assert.equal(out[0].text.link.url, "https://docs.dev")
  assert.equal(out[0].text.content, "docs")
})

test("fromTagged splits content over 2000 chars", () => {
  const out = fromTagged("a".repeat(4500), { links: [], equations: [] })
  assert.ok(out.every((r: any) => r.text.content.length <= 2000))
  assert.equal(out.map((r: any) => r.text.content).join(""), "a".repeat(4500))
})

test("tagSignature ignores order but not counts", () => {
  assert.equal(tagSignature("<b>x</b><a id=0>y</a>"), tagSignature("<a id=0>y</a> <b>x</b>"))
  assert.notEqual(tagSignature("<b>x</b>"), tagSignature("<b>x</b><b>z</b>"))
  assert.notEqual(tagSignature("<a id=0>x</a>"), tagSignature("<a id=1>x</a>"))
})

test("neighbouring items with the same formatting share one tag", () => {
  const t = toTagged([txt("굵", { bold: true }), txt("게", { bold: true }), txt(" 보통")])
  assert.equal(t.text, "<b>굵게</b> 보통")
})

test("neighbouring items with the same link share one link tag", () => {
  const t = toTagged([txt("공식", {}, "https://d"), txt(" 문서", { bold: true }, "https://d")])
  assert.equal(t.text, "<a id=0>공식<b> 문서</b></a>")
  assert.deepEqual(t.links, ["https://d"])
})
