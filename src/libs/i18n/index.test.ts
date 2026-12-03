import { test } from "node:test"
import assert from "node:assert/strict"
import { I18N_KEYS, postLang, postPath, t, dateLocale } from "./index"

test("postPath encodes korean slug and prefixes en", () => {
  assert.equal(postPath("ko", "자바"), "/%EC%9E%90%EB%B0%94")
  assert.equal(postPath("en", "java"), "/en/java")
})

test("postLang defaults to ko", () => {
  assert.equal(postLang({}), "ko")
  assert.equal(postLang({ lang: ["en"] }), "en")
  assert.equal(postLang({ lang: ["ko"] }), "ko")
})

test("every key has ko and en text", () => {
  for (const k of I18N_KEYS) {
    assert.ok(t("ko", k), `ko ${k}`)
    assert.ok(t("en", k), `en ${k}`)
  }
})

test("dateLocale", () => {
  assert.equal(dateLocale("en"), "en-US")
  assert.equal(dateLocale("ko"), "ko-KR")
})
