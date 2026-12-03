import { test } from "node:test"
import assert from "node:assert/strict"
import { findAlternates, findSource } from "./translations"

const post = (over: object) => ({
  id: "x", slug: "s", title: "T", date: { start_date: "2024-01-01" }, createdTime: "",
  status: ["Public"], type: ["Post"], fullWidth: false, ...over,
}) as any
const ko = post({ id: "2b1c0a7e-1f0b-4c8e-9d2a-0123456789ab", slug: "mockito", title: "모키토" })
const en = post({ id: "e1", slug: "mockito-basics", lang: ["en"], sourceId: "2b1c0a7e-1f0b-4c8e-9d2a-0123456789ab" })

test("korean post with public translation gets both slugs", () => {
  assert.deepEqual(findAlternates([ko, en], ko), { ko: "mockito", en: "mockito-basics" })
})

test("translation matches sourceId with or without hyphens", () => {
  const bare = { ...en, sourceId: "2b1c0a7e1f0b4c8e9d2a0123456789ab" }
  assert.deepEqual(findAlternates([ko, bare], ko), { ko: "mockito", en: "mockito-basics" })
  assert.equal(findSource([ko, bare], bare)?.slug, "mockito")
})

test("private translation is not an alternate", () => {
  assert.deepEqual(findAlternates([ko, { ...en, status: ["Private"] }], ko), { ko: "mockito" })
})

test("english post gets its source slug", () => {
  assert.deepEqual(findAlternates([ko, en], en), { ko: "mockito", en: "mockito-basics" })
})

test("english post without source returns null", () => {
  assert.equal(findAlternates([en], en), null)
})

test("english post whose source is private returns null", () => {
  assert.equal(findAlternates([{ ...ko, status: ["Private"] }, en], en), null)
})
