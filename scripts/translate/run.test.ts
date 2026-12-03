import { test } from "node:test"
import assert from "node:assert/strict"
import { translateAll, translatePost, type Deps } from "./run"
import { UsageLimitError } from "./claude"
import type { DbPost } from "./notionSource"
import { sourceHash } from "./hash"

const rt = (s: string) => [{ type: "text", text: { content: s, link: null }, plain_text: s }]
const blocksOf = (s: string) => [{ id: `b-${s}`, type: "paragraph", paragraph: { rich_text: rt(s) } }]

const post = (over: Partial<DbPost>): DbPost => ({
  id: "k1", title: "모키토", summary: "요약", slug: "mockito", status: "Public", type: "Post", lang: "ko",
  lastEditedTime: "2026-12-03T10:00:00.000Z", tags: [], authorIds: [], thumbnail: [], date: "2024-01-01", ...over,
})

function fakeDeps(posts: DbPost[], over: Partial<Deps> = {}) {
  const log: string[] = []
  const calls = { translate: 0, create: [] as any[], overwrite: [] as any[], revalidate: [] as string[][], sleep: 0 }
  const deps: Deps = {
    site: "https://site",
    getPost: async (id) => posts.find((p) => p.id === id)!,
    listPosts: async () => posts,
    fetchTree: async (id) => blocksOf(posts.find((p) => p.id === id)?.title ?? id) as any,
    translate: async (segments) => {
      calls.translate++
      return {
        translations: new Map(segments.map((s) => [s.id, s.id === "__title" ? "Mockito Basics" : `EN ${s.text}`])),
        usage: { inputTokens: 10, outputTokens: 5, calls: 1 },
      }
    },
    createPage: async (input) => (calls.create.push(input), "en-new"),
    overwritePage: async (id, input) => void calls.overwrite.push({ id, ...input }),
    revalidate: async (paths) => void calls.revalidate.push(paths),
    sleep: async () => void calls.sleep++,
    log: (m) => void log.push(m),
    ...over,
  }
  return { deps, calls, log }
}

test("create path writes the page and revalidates four paths", async () => {
  const { deps, calls } = fakeDeps([post({})])
  const result: any = await translatePost(deps, "k1", { force: false, waitForPublic: false, taken: new Set(["mockito"]) })
  assert.equal(result.kind, "created")
  assert.equal(result.enUrl, "https://site/en/mockito-basics")
  assert.equal(calls.create[0].slug, "mockito-basics")
  assert.equal(calls.create[0].title, "Mockito Basics")
  assert.deepEqual(calls.revalidate[0], ["/en/mockito-basics", "/mockito", "/en", "/"])
  assert.deepEqual(result.usage, { inputTokens: 10, outputTokens: 5, calls: 1 })
})

test("unchanged source makes no translate call", async () => {
  const hash = sourceHash({ title: "모키토", summary: "요약", blocks: blocksOf("모키토") as any })
  const en = post({ id: "e1", lang: "en", sourceId: "k1", slug: "mockito-basics", sourceHash: hash })
  const { deps, calls } = fakeDeps([post({}), en])
  const result = await translatePost(deps, "k1", { force: false, waitForPublic: false })
  assert.equal(result.kind, "skipped")
  assert.equal(calls.translate, 0)
})

test("changed source overwrites the existing english page and keeps its slug", async () => {
  const en = post({ id: "e1", lang: "en", sourceId: "k-1".replace("-", ""), slug: "mockito-basics", sourceHash: "old", translatedAt: "2026-12-03T10:00:00.000Z", lastEditedTime: "2026-12-03T10:00:30.000Z" })
  const { deps, calls } = fakeDeps([post({ id: "k1" }), en])
  const result: any = await translatePost(deps, "k1", { force: false, waitForPublic: false })
  assert.equal(result.kind, "updated")
  assert.equal(calls.overwrite[0].id, "e1")
  assert.equal(result.enUrl, "https://site/en/mockito-basics")
})

test("english page id given is skipped", async () => {
  const { deps, calls } = fakeDeps([post({ id: "e1", lang: "en" })])
  const result: any = await translatePost(deps, "e1", { force: false, waitForPublic: false })
  assert.equal(result.kind, "skipped")
  assert.match(result.reason, /english/)
  assert.equal(calls.translate, 0)
})

test("waits until status becomes Public", async () => {
  let reads = 0
  const { deps, calls } = fakeDeps([post({})], {
    getPost: async () => post({ status: ++reads < 3 ? "Private" : "Public" }),
  })
  const result = await translatePost(deps, "k1", { force: false, waitForPublic: true })
  assert.equal(result.kind, "created")
  assert.equal(calls.sleep, 2)
})

test("gives up when the post never becomes Public", async () => {
  const { deps, calls } = fakeDeps([post({ status: "Private" })])
  const result: any = await translatePost(deps, "k1", { force: false, waitForPublic: true })
  assert.equal(result.kind, "skipped")
  assert.equal(calls.translate, 0)
})

test("usage limit returns limit and writes nothing", async () => {
  const { deps, calls } = fakeDeps([post({})], {
    translate: async () => {
      throw new UsageLimitError("limit reached")
    },
  })
  const result = await translatePost(deps, "k1", { force: false, waitForPublic: false })
  assert.equal(result.kind, "limit")
  assert.equal(calls.create.length, 0)
})

test("a failure is reported with its error", async () => {
  const { deps } = fakeDeps([post({})], { createPage: async () => { throw new Error("notion 400") } })
  const result: any = await translatePost(deps, "k1", { force: false, waitForPublic: false })
  assert.equal(result.kind, "failed")
  assert.match(result.error, /notion 400/)
})

test("dry run reports the planned action without translating", async () => {
  const { deps, calls } = fakeDeps([post({})])
  const result: any = await translatePost(deps, "k1", { force: false, waitForPublic: false, dryRun: true })
  assert.equal(result.kind, "skipped")
  assert.match(result.reason, /create/)
  assert.equal(calls.translate, 0)
})

test("translateAll stops starting new posts after a limit", async () => {
  const posts = [1, 2, 3, 4, 5].map((i) => post({ id: `k${i}`, slug: `s${i}`, title: `t${i}`, date: `2024-01-0${i}` }))
  let n = 0
  const { deps } = fakeDeps(posts, {
    translate: async (segments) => {
      if (++n === 2) throw new UsageLimitError("limit")
      return { translations: new Map(segments.map((s) => [s.id, `EN ${s.text}`])), usage: { inputTokens: 1, outputTokens: 1, calls: 1 } }
    },
  })
  const { results, remaining } = await translateAll(deps, { force: false, concurrency: 1 })
  assert.deepEqual(results.map((r) => r.kind), ["created", "limit"])
  assert.equal(remaining, 4)
})

test("translateAll only takes public korean posts, newest first, up to the limit", async () => {
  const posts = [
    post({ id: "old", slug: "old", title: "old", date: "2024-01-01" }),
    post({ id: "new", slug: "new", title: "new", date: "2024-05-01" }),
    post({ id: "priv", slug: "priv", status: "Private" }),
    post({ id: "page", slug: "about", type: "Page" }),
    post({ id: "en", slug: "en", lang: "en", sourceId: "zzz" }),
  ]
  const { deps, calls } = fakeDeps(posts)
  const { results, remaining } = await translateAll(deps, { force: false, concurrency: 2, limit: 1 })
  assert.equal(results.length, 1)
  assert.equal(calls.create[0].source.id, "new")
  assert.equal(remaining, 1)
})

test("a Notion read failure fails only that post and the run continues", async () => {
  const posts = [1, 2, 3].map((i) => post({ id: `k${i}`, slug: `s${i}`, title: `t${i}`, date: `2024-01-0${i}` }))
  const { deps } = fakeDeps(posts, {
    fetchTree: async (id) => {
      if (id === "k2") throw new Error("notion 502")
      return blocksOf(id) as any
    },
  })
  const { results, remaining } = await translateAll(deps, { force: false, concurrency: 1 })
  assert.deepEqual(results.map((r) => r.kind), ["created", "failed", "created"])
  assert.match(results[1].error!, /notion 502/)
  assert.equal(remaining, 0)
})

test("segments that fell back are counted in the result", async () => {
  const { deps } = fakeDeps([post({})], {
    translate: async (segments) => ({
      translations: new Map(segments.map((s) => [s.id, s.text])),
      usage: { inputTokens: 1, outputTokens: 1, calls: 1 },
      fallbacks: ["b-모키토:rich_text"],
    }),
  })
  const result: any = await translatePost(deps, "k1", { force: false, waitForPublic: false })
  assert.equal(result.fallbackSegments, 1)
})

test("names without an English label are translated with the post and saved", async () => {
  const saved: Record<string, string>[] = []
  let sent: string[] = []
  const { deps } = fakeDeps([post({ tags: ["Java", "테스트", "새 태그"], category: "💻 개발", series: "새 시리즈" })], {
    labels: () => ({ 테스트: "Testing" }),
    saveLabels: (entries) => void saved.push(entries),
    translate: async (segments) => {
      sent = segments.map((s) => s.id)
      return { translations: new Map(segments.map((s) => [s.id, `EN ${s.text}`])), usage: { inputTokens: 1, outputTokens: 1, calls: 1 } }
    },
  })
  await translatePost(deps, "k1", { force: false, waitForPublic: false })
  assert.deepEqual(sent.filter((id) => id.startsWith("__label:")), ["__label:새 태그", "__label:💻 개발", "__label:새 시리즈"])
  assert.deepEqual(saved, [{ "새 태그": "EN 새 태그", "💻 개발": "EN 💻 개발", "새 시리즈": "EN 새 시리즈" }])
})

test("no label work when every name is known or has no Korean", async () => {
  const saved: any[] = []
  const { deps } = fakeDeps([post({ tags: ["Java"], category: "💻 개발" })], {
    labels: () => ({ "💻 개발": "💻 Development" }),
    saveLabels: (e) => void saved.push(e),
  })
  await translatePost(deps, "k1", { force: false, waitForPublic: false })
  assert.equal(saved.length, 0)
})
