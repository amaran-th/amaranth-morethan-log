import { test } from "node:test"
import assert from "node:assert/strict"
import { buildPostUrlEntries } from "./sitemap"

const post = (over: object) => ({
  id: "x", slug: "s", title: "T", date: { start_date: "2024-01-01" }, createdTime: "",
  status: ["Public"], type: ["Post"], fullWidth: false, ...over,
}) as any
const ko = post({ id: "k1", slug: "mockito" })
const en = post({ id: "e1", slug: "mockito-basics", lang: ["en"], sourceId: "k1" })

test("paired posts list each other as alternates", () => {
  const xml = buildPostUrlEntries([ko, en]).join("")
  assert.match(xml, /<loc>https:\/\/amaran-th\.vercel\.app\/en\/mockito-basics<\/loc>/)
  assert.match(xml, /<loc>https:\/\/amaran-th\.vercel\.app\/mockito<\/loc>/)
  assert.equal((xml.match(/hreflang="en"/g) ?? []).length, 2)
  assert.equal((xml.match(/hreflang="x-default"/g) ?? []).length, 2)
})

test("unpaired korean post has no alternate links", () => {
  assert.doesNotMatch(buildPostUrlEntries([ko]).join(""), /xhtml:link/)
})

test("english post whose source is private is listed without alternates", () => {
  const xml = buildPostUrlEntries([{ ...ko, status: ["Private"] }, en]).join("")
  assert.match(xml, /\/en\/mockito-basics/)
  assert.doesNotMatch(xml, /xhtml:link/)
  assert.doesNotMatch(xml, /<loc>https:\/\/amaran-th\.vercel\.app\/mockito<\/loc>/)
})
