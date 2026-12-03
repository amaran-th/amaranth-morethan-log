import { test } from "node:test"
import assert from "node:assert/strict"
import { label } from "./labels"

test("English names for tags, categories and series", () => {
  assert.equal(label("en", "테스트"), "Testing")
  assert.equal(label("en", "💻 개발"), "💻 Development")
  assert.equal(label("en", "📂 All"), "📂 All")
})

test("Korean names stay as they are, and unknown names fall back to the original", () => {
  assert.equal(label("ko", "테스트"), "테스트")
  assert.equal(label("en", "Java"), "Java")
  assert.equal(label("en", "새 태그"), "새 태그")
})
