import { test } from "node:test"
import assert from "node:assert/strict"
import { filterPosts } from "./filterPosts"

const post = (over: object = {}) => ({
  id: "x", slug: "a", title: "T", date: { start_date: "2024-01-01" }, createdTime: "",
  status: ["Public"], type: ["Post"], fullWidth: false, ...over,
}) as any
const ko = post({ slug: "a" })
const en = post({ slug: "b", lang: ["en"] })

test("filterPosts excludes english posts by default", () => {
  assert.deepEqual(filterPosts([ko, en]).map((p) => p.slug), ["a"])
})

test("filterPosts lang en returns only english posts", () => {
  assert.deepEqual(filterPosts([ko, en], { lang: "en" }).map((p) => p.slug), ["b"])
})

test("explicit ko lang treats posts without lang as korean", () => {
  assert.deepEqual(filterPosts([ko, en], { lang: "ko", acceptStatus: ["Public"] }).map((p) => p.slug), ["a"])
})
