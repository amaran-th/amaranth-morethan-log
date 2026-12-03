import { test } from "node:test"
import assert from "node:assert/strict"
import { extractPageId, verifySecret } from "./webhook"

test("verifySecret", () => {
  assert.equal(verifySecret("abc", "abc"), true)
  assert.equal(verifySecret("abd", "abc"), false)
  assert.equal(verifySecret("ab", "abc"), false)
  assert.equal(verifySecret(undefined, "abc"), false)
  assert.equal(verifySecret("abc", undefined), false)
  assert.equal(verifySecret("", ""), false)
  assert.equal(verifySecret(["abc"], "abc"), true)
})

test("extractPageId finds data.id", () => {
  assert.equal(extractPageId({ data: { id: "2b1c0a7e-1f0b-4c8e-9d2a-0123456789ab" } }), "2b1c0a7e-1f0b-4c8e-9d2a-0123456789ab")
})

test("extractPageId falls back to id and page.id", () => {
  assert.equal(extractPageId({ id: "2b1c0a7e1f0b4c8e9d2a0123456789ab" }), "2b1c0a7e1f0b4c8e9d2a0123456789ab")
  assert.equal(extractPageId({ page: { id: "2b1c0a7e1f0b4c8e9d2a0123456789ab" } }), "2b1c0a7e1f0b4c8e9d2a0123456789ab")
})

test("extractPageId rejects non-id values", () => {
  assert.equal(extractPageId({ data: { id: "../x" } }), null)
  assert.equal(extractPageId(null), null)
  assert.equal(extractPageId("2b1c0a7e1f0b4c8e9d2a0123456789ab"), null)
})
