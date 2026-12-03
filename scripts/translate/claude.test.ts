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

test("retries only the segments that failed", async () => {
  const stdins: string[] = []
  const exec: ClaudeExec = async (_a, stdin) => {
    stdins.push(stdin)
    return stdins.length === 1 ? ok([{ id: "a", text: "A" }]) : ok([{ id: "b", text: "B" }])
  }
  const { translations } = await translateSegments([{ id: "a", text: "x" }, { id: "b", text: "y" }], { exec })
  assert.deepEqual(JSON.parse(stdins[1]).map((s: any) => s.id), ["b"])
  assert.equal(translations.get("a"), "A")
  assert.equal(translations.get("b"), "B")
})

test("a segment that never validates falls back instead of failing the post", async () => {
  const exec: ClaudeExec = async () => ok([{ id: "a", text: "Hello <b>world" }])
  const { translations, fallbacks } = await translateSegments(
    [{ id: "a", text: "<b>안녕</b> 세상" }, { id: "b", text: "그대로" }],
    { exec, retries: 1 }
  )
  assert.equal(translations.get("a"), "Hello world")
  assert.equal(translations.has("b"), false)
  assert.deepEqual(fallbacks.sort(), ["a", "b"])
})

test("usage limit output raises UsageLimitError", async () => {
  const exec: ClaudeExec = async () => ({ code: 1, stdout: JSON.stringify({ is_error: true, result: "Claude AI usage limit reached|1764800000" }) })
  await assert.rejects(translateSegments([{ id: "a", text: "x" }], { exec }), UsageLimitError)
})

for (const message of [
  "Claude AI usage limit reached|1764800000",
  "You've hit your limit · resets 3am (Asia/Seoul)",
  "5-hour limit reached ∙ resets 2pm",
  "You're out of extra usage",
]) {
  test(`usage limit wording is detected: ${message}`, async () => {
    const exec: ClaudeExec = async () => ({ code: 1, stdout: JSON.stringify({ is_error: true, result: message }) })
    await assert.rejects(translateSegments([{ id: "a", text: "x" }], { exec }), UsageLimitError)
  })
}

test("a temporary API rate limit is not the subscription limit", async () => {
  let n = 0
  const exec: ClaudeExec = async (a, s) =>
    ++n === 1 ? { code: 1, stdout: JSON.stringify({ is_error: true, result: "API Error: 429 rate_limit_error" }) } : upper(a, s)
  const { translations } = await translateSegments([{ id: "a", text: "x" }], { exec })
  assert.equal(translations.get("a"), "X")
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
