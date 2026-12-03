import { test } from "node:test"
import assert from "node:assert/strict"
import { UsageLimitError, translateSegments, type ClaudeExec } from "./claude"

const usage = { input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 1, output_tokens: 7 }
const ok = (items: { id: string; text: string }[]) =>
  ({ code: 0, stdout: JSON.stringify({ is_error: false, subtype: "success", structured_output: { items }, usage }) })

// A fake claude that "translates" by uppercasing each segment's text.
const upper: ClaudeExec = async (_args, stdin) => {
  const items = JSON.parse(stdin).map((s: any) => ({ id: s.id, text: s.text.toUpperCase() }))
  return ok(items)
}

test("splits into batches and sums usage", async () => {
  const calls: string[] = []
  const exec: ClaudeExec = async (args, stdin) => {
    calls.push(stdin)
    return upper(args, stdin)
  }
  const segments = [{ id: "a", text: "x".repeat(30) }, { id: "b", text: "y".repeat(30) }]
  const { translations, usage: total } = await translateSegments(segments, { exec, maxChars: 40 })
  assert.equal(calls.length, 2)
  assert.equal(translations.get("a"), "X".repeat(30))
  assert.equal(translations.get("b"), "Y".repeat(30))
  assert.deepEqual(total, { inputTokens: 32, outputTokens: 14, calls: 2 })
})

test("passes json schema and disables tools", async () => {
  let seen: string[] = []
  await translateSegments([{ id: "a", text: "x" }], {
    exec: async (args, stdin) => {
      seen = args
      return upper(args, stdin)
    },
  })
  assert.ok(seen.includes("-p"))
  assert.equal(seen[seen.indexOf("--output-format") + 1], "json")
  assert.ok(seen.includes("--json-schema"))
  assert.equal(seen[seen.indexOf("--tools") + 1], "")
})

test("retries a batch whose tags changed then succeeds", async () => {
  let n = 0
  const exec: ClaudeExec = async () => (++n === 1 ? ok([{ id: "a", text: "Hello" }]) : ok([{ id: "a", text: "<b>Hello</b>" }]))
  const { translations, usage: total } = await translateSegments([{ id: "a", text: "<b>안녕</b>" }], { exec })
  assert.equal(translations.get("a"), "<b>Hello</b>")
  assert.equal(total.calls, 2)
})

test("throws after retries when ids are missing", async () => {
  const exec: ClaudeExec = async () => ok([{ id: "a", text: "A" }])
  await assert.rejects(
    translateSegments([{ id: "a", text: "x" }, { id: "b", text: "y" }], { exec, retries: 1 }),
    /translation validation failed: b/
  )
})

test("usage limit output raises UsageLimitError", async () => {
  const exec: ClaudeExec = async () => ({ code: 1, stdout: JSON.stringify({ is_error: true, result: "Claude AI usage limit reached|1764800000" }) })
  await assert.rejects(translateSegments([{ id: "a", text: "x" }], { exec }), UsageLimitError)
})

test("other claude errors are not usage limits", async () => {
  const exec: ClaudeExec = async () => ({ code: 1, stdout: "", stderr: "spawn claude ENOENT" })
  await assert.rejects(translateSegments([{ id: "a", text: "x" }], { exec, retries: 0 }), (err: any) => !(err instanceof UsageLimitError))
})

test("no segments makes no call", async () => {
  let called = false
  const { usage: total } = await translateSegments([], { exec: async (a, s) => ((called = true), upper(a, s)) })
  assert.equal(called, false)
  assert.equal(total.calls, 0)
})
