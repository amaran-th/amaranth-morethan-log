import { test } from "node:test"
import assert from "node:assert/strict"
import { formatComment, postComment } from "./notify"
import { revalidatePaths } from "./revalidate"

test("no translation call means no comment", () => {
  assert.equal(formatComment([], {}), null)
})

test("comment mentions owner and shows tokens", () => {
  const body = formatComment(
    [{ kind: "created", title: "Mockito", koUrl: "https://k", enUrl: "https://e", usage: { inputTokens: 12340, outputTokens: 9870, calls: 3 } }],
    { runUrl: "https://run" }
  )!
  assert.match(body, /^@amaran-th/)
  assert.match(body, /12,340/)
  assert.match(body, /9,870/)
  assert.match(body, /https:\/\/e/)
  assert.match(body, /https:\/\/run/)
})

test("failure shows the error", () => {
  const body = formatComment([{ kind: "failed", title: "T", koUrl: "k", error: "boom" }], {})!
  assert.match(body, /boom/)
})

test("limit result reports remaining posts and totals", () => {
  const body = formatComment(
    [
      { kind: "created", title: "A", koUrl: "k", enUrl: "e", usage: { inputTokens: 100, outputTokens: 50, calls: 1 } },
      { kind: "limit", title: "B", koUrl: "k2" },
    ],
    { remaining: 7 }
  )!
  assert.match(body, /7/)
  assert.match(body, /100/)
})

function fakeFetch(existing: any[]) {
  const calls: { method: string; url: string; body?: any }[] = []
  const impl = async (url: any, init: any = {}) => {
    const method = init.method ?? "GET"
    calls.push({ method, url: String(url), body: init.body ? JSON.parse(init.body) : undefined })
    if (method === "GET") return new Response(JSON.stringify(existing), { status: 200 })
    if (String(url).endsWith("/issues")) return new Response(JSON.stringify({ number: 42 }), { status: 201 })
    return new Response("{}", { status: 201 })
  }
  return { impl: impl as typeof fetch, calls }
}

test("postComment creates the log issue once then comments", async () => {
  const { impl, calls } = fakeFetch([])
  await postComment("hi", { token: "t", repo: "o/r", fetchImpl: impl })
  assert.deepEqual(calls.map((c) => c.method), ["GET", "POST", "POST"])
  assert.match(calls[0].url, /labels=translation-log/)
  assert.deepEqual(calls[1].body.labels, ["translation-log"])
  assert.match(calls[2].url, /\/issues\/42\/comments$/)
  assert.equal(calls[2].body.body, "hi")
})

test("postComment reuses existing log issue", async () => {
  const { impl, calls } = fakeFetch([{ number: 7 }])
  await postComment("hi", { token: "t", repo: "o/r", fetchImpl: impl })
  assert.deepEqual(calls.map((c) => c.method), ["GET", "POST"])
  assert.match(calls[1].url, /\/issues\/7\/comments$/)
})

test("revalidatePaths encodes each path and survives failures", async () => {
  const urls: string[] = []
  const impl = (async (url: any) => {
    urls.push(String(url))
    return new Response("", { status: urls.length === 1 ? 500 : 200 })
  }) as typeof fetch
  await revalidatePaths(["/자바", "/en/java"], { site: "https://s", secret: "x", fetchImpl: impl, log: () => {} })
  assert.equal(urls.length, 2)
  assert.equal(urls[1], "https://s/api/revalidate?secret=x&path=%2Fen%2Fjava")
})

test("comment lists segments left without formatting", () => {
  const body = formatComment([{ kind: "created", title: "A", koUrl: "k", enUrl: "e", fallbackSegments: 2 }], {})!
  assert.match(body, /2/)
  assert.match(body, /서식/)
})
