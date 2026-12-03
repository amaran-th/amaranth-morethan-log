import { test } from "node:test"
import assert from "node:assert/strict"
import { sourceHash } from "./hash"
import { englishSlug } from "./slug"
import { decideAction } from "./plan"

const image = (url: string) => ({
  id: "i1", type: "image", created_time: "a", last_edited_time: "b",
  image: { type: "file", file: { url, expiry_time: "x" }, caption: [] },
})
const para = (text: string) => ({
  id: "p1", type: "paragraph", last_edited_time: "z",
  paragraph: { rich_text: [{ type: "text", text: { content: text, link: null }, plain_text: text }] },
})

test("hash ignores signed image urls and timestamps", () => {
  const a = sourceHash({ title: "t", summary: "s", blocks: [image("https://s3/a.png?X-Amz=1")] as any })
  const b = sourceHash({ title: "t", summary: "s", blocks: [{ ...image("https://s3/a.png?X-Amz=2"), last_edited_time: "c" }] as any })
  assert.equal(a, b)
})

test("hash changes when text, title or summary changes", () => {
  const base = sourceHash({ title: "t", summary: "s", blocks: [para("가")] as any })
  assert.notEqual(base, sourceHash({ title: "t", summary: "s", blocks: [para("나")] as any }))
  assert.notEqual(base, sourceHash({ title: "t2", summary: "s", blocks: [para("가")] as any }))
  assert.notEqual(base, sourceHash({ title: "t", summary: "s2", blocks: [para("가")] as any }))
})

test("english slug", () => {
  assert.equal(englishSlug("How to Use Mockito: Basics!", new Set()), "how-to-use-mockito-basics")
  assert.equal(englishSlug("How to Use Mockito: Basics!", new Set(["how-to-use-mockito-basics"])), "how-to-use-mockito-basics-2")
  assert.equal(englishSlug("자바", new Set()), "post")
  assert.equal(englishSlug("  --Spring   @Transactional--  ", new Set()), "spring-transactional")
})

test("english slug cuts long titles at a word boundary", () => {
  const slug = englishSlug("word ".repeat(40), new Set())
  assert.ok(slug.length <= 80)
  assert.ok(!slug.endsWith("-"))
  assert.match(slug, /^(word-)*word$/)
})

const ex = (sourceHash: string, translatedAt: string, lastEditedTime: string) => ({
  sourceHash,
  translatedAt: `2026-12-03T${translatedAt}:00.000Z`,
  lastEditedTime: `2026-12-03T${lastEditedTime}:00.000Z`,
})

test("decideAction", () => {
  assert.equal(decideAction({ hash: "h", force: false }), "create")
  assert.equal(decideAction({ existing: ex("h", "10:00", "10:01"), hash: "h", force: true }), "skip-unchanged")
  assert.equal(decideAction({ existing: ex("old", "10:00", "10:01"), hash: "h", force: false }), "update")
  assert.equal(decideAction({ existing: ex("old", "10:00", "10:30"), hash: "h", force: false }), "skip-manual-edit")
  assert.equal(decideAction({ existing: ex("old", "10:00", "10:30"), hash: "h", force: true }), "update")
})

test("an English page without a hash is an unfinished write and is redone", () => {
  assert.equal(decideAction({ existing: { sourceHash: "", translatedAt: undefined, lastEditedTime: "2026-12-03T11:00:00.000Z" }, hash: "h", force: false }), "update")
  assert.equal(decideAction({ existing: { ...ex("", "10:00", "10:30") }, hash: "h", force: false }), "update")
})

test("hash ignores the signed url of an uploaded callout icon", () => {
  const callout = (url: string) => [{ id: "c1", type: "callout", callout: { rich_text: [], icon: { type: "file", file: { url, expiry_time: url } } } }]
  const a = sourceHash({ title: "t", summary: "", blocks: callout("https://s3/a?sig=1") as any })
  const b = sourceHash({ title: "t", summary: "", blocks: callout("https://s3/a?sig=2") as any })
  assert.equal(a, b)
})
