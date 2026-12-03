import { test } from "node:test"
import assert from "node:assert/strict"
import { createThrottle } from "../migrate-legacy/notion"
import { ensureSchema, fetchBlockTree, parseDbPost } from "./notionSource"
import { createEnglishPage, overwriteEnglishPage } from "./notionWrite"

const run = createThrottle({ minIntervalMs: 0, sleep: async () => {} })
const rt = (s: string) => [{ type: "text", text: { content: s, link: null }, plain_text: s }]

const sourcePage = {
  id: "src-1",
  last_edited_time: "2026-12-03T10:00:00.000Z",
  properties: {
    title: { type: "title", title: rt("모키토") },
    summary: { type: "rich_text", rich_text: rt("요약") },
    slug: { type: "rich_text", rich_text: rt("mockito") },
    status: { type: "select", select: { name: "Public" } },
    type: { type: "select", select: { name: "Post" } },
    category: { type: "select", select: { name: "💻 개발" } },
    tags: { type: "multi_select", multi_select: [{ name: "Java" }, { name: "테스트" }] },
    series: { type: "select", select: null },
    date: { type: "date", date: { start: "2024-05-01" } },
    author: { type: "people", people: [{ id: "u1" }] },
    thumbnail: { type: "files", files: [{ name: "a.png", type: "external", external: { url: "https://x/a.png" } }] },
  },
}

function fakeApi(pages: Record<string, any[]> = {}) {
  const calls: { op: string; args: any }[] = []
  let n = 0
  const api: any = {
    blocks: {
      children: {
        list: async ({ block_id }: any) => ({ results: pages[block_id] ?? [], has_more: false, next_cursor: null }),
        append: async (args: any) => {
          calls.push({ op: "append", args })
          return { results: args.children.map(() => ({ id: `new${n++}` })) }
        },
      },
      delete: async (args: any) => calls.push({ op: "delete", args }),
    },
    pages: {
      create: async (args: any) => (calls.push({ op: "create", args }), { id: "en-1" }),
      update: async (args: any) => (calls.push({ op: "update", args }), {}),
    },
    fileUploads: {
      create: async (args: any) => (calls.push({ op: "upload", args }), { id: "fu-1" }),
      send: async () => ({}),
    },
    databases: {
      retrieve: async () => ({ properties: { title: {}, slug: {}, lang: { type: "select" } } }),
      update: async (args: any) => (calls.push({ op: "schema", args }), {}),
    },
  }
  return { api, calls }
}

test("parseDbPost reads the properties the script needs", () => {
  const post = parseDbPost(sourcePage)
  assert.equal(post.title, "모키토")
  assert.equal(post.slug, "mockito")
  assert.equal(post.lang, "ko")
  assert.deepEqual(post.tags, ["Java", "테스트"])
  assert.equal(post.status, "Public")
  assert.equal(post.lastEditedTime, "2026-12-03T10:00:00.000Z")
})

test("fetchBlockTree recurses into children", async () => {
  const { api } = fakeApi({
    page: [{ id: "a", type: "toggle", has_children: true, toggle: { rich_text: [] } }],
    a: [{ id: "b", type: "paragraph", has_children: false, paragraph: { rich_text: [] } }],
  })
  const tree = await fetchBlockTree(api, run, "page")
  assert.equal(tree[0].children![0].id, "b")
})

test("fetchBlockTree does not descend into child pages", async () => {
  const { api } = fakeApi({ page: [{ id: "c", type: "child_page", has_children: true, child_page: { title: "x" } }], c: [{ id: "x" }] })
  const tree = await fetchBlockTree(api, run, "page")
  assert.equal(tree[0].children, undefined)
})

test("hosted image is re-uploaded when fetchFile is given", async () => {
  const { api, calls } = fakeApi({
    page: [{ id: "i", type: "image", has_children: false, image: { type: "file", file: { url: "https://s3/x.png?sig", expiry_time: "t" }, caption: [] } }],
  })
  const fetchFile = async () => ({ filename: "x.png", contentType: "image/png", data: Buffer.from("png") })
  const tree = await fetchBlockTree(api, run, "page", { fetchFile })
  assert.deepEqual(tree[0].image, { type: "file_upload", file_upload: { id: "fu-1" }, caption: [] })
  assert.equal(calls.filter((c) => c.op === "upload").length, 1)
})

test("external image keeps its url", async () => {
  const image = { type: "external", external: { url: "https://x/y.png" }, caption: [] }
  const { api } = fakeApi({ page: [{ id: "i", type: "image", has_children: false, image }] })
  const tree = await fetchBlockTree(api, run, "page", { fetchFile: async () => { throw new Error("no") } })
  assert.deepEqual(tree[0].image, image)
})

test("createEnglishPage creates a private page and publishes it with the hash last", async () => {
  const { api, calls } = fakeApi()
  const id = await createEnglishPage(api, run, "db", {
    source: parseDbPost(sourcePage), title: "Mockito", summary: "Summary", slug: "mockito-basics", hash: "h1",
    blocks: [{ object: "block", type: "paragraph", paragraph: { rich_text: rt("Hi") } }],
  })
  assert.equal(id, "en-1")
  const create = calls.find((c) => c.op === "create")!.args.properties
  assert.equal(create.status.select.name, "Private")
  assert.equal(create.lang.select.name, "en")
  assert.equal(create.sourceId.rich_text[0].text.content, "src-1")
  assert.equal(create.slug.rich_text[0].text.content, "mockito-basics")
  assert.deepEqual(create.tags.multi_select, [{ name: "Java" }, { name: "테스트" }])
  assert.equal(create.sourceHash, undefined)
  const ops = calls.map((c) => c.op)
  assert.deepEqual(ops, ["create", "append", "update"])
  const last = calls[2].args.properties
  assert.equal(last.status.select.name, "Public")
  assert.equal(last.sourceHash.rich_text[0].text.content, "h1")
  assert.ok(last.translatedAt.date.start)
})

test("overwriteEnglishPage clears the hash first, keeps the slug and writes the hash last", async () => {
  const { api, calls } = fakeApi({ "en-1": [{ id: "old" }] })
  await overwriteEnglishPage(api, run, "en-1", {
    source: parseDbPost(sourcePage), title: "Mockito 2", summary: "S", hash: "h2",
    blocks: [{ object: "block", type: "paragraph", paragraph: { rich_text: rt("New") } }],
  })
  const ops = calls.map((c) => c.op)
  assert.deepEqual(ops, ["update", "delete", "append", "update"])
  assert.equal(calls[0].args.properties.sourceHash.rich_text.length, 0)
  const last = calls[3].args.properties
  assert.equal(last.slug, undefined)
  assert.equal(last.title.title[0].text.content, "Mockito 2")
  assert.equal(last.sourceHash.rich_text[0].text.content, "h2")
  // tags, date and the rest follow the source on every overwrite
  assert.deepEqual(last.tags.multi_select.map((t: any) => t.name), ["Java", "테스트"])
  assert.equal(last.date.date.start, "2024-05-01")
})

test("ensureSchema adds only missing properties", async () => {
  const { api, calls } = fakeApi()
  await ensureSchema(api, run, "db")
  const added = Object.keys(calls.find((c) => c.op === "schema")!.args.properties).sort()
  assert.deepEqual(added, ["sourceHash", "sourceId", "translatedAt"])
})

test("createEnglishPage can publish with another status", async () => {
  const { api, calls } = fakeApi()
  await createEnglishPage(api, run, "db", {
    source: parseDbPost(sourcePage), title: "M", summary: "S", slug: "m", hash: "h", blocks: [], publishStatus: "PublicOnDetail",
  })
  assert.equal(calls.at(-1)!.args.properties.status.select.name, "PublicOnDetail")
})

test("overwriteEnglishPage publishes the page, finishing an interrupted create", async () => {
  const { api, calls } = fakeApi({ "en-1": [] })
  await overwriteEnglishPage(api, run, "en-1", {
    source: parseDbPost(sourcePage), title: "M", summary: "S", hash: "h", blocks: [], publishStatus: "PublicOnDetail",
  })
  assert.equal(calls.at(-1)!.args.properties.status.select.name, "PublicOnDetail")
})
