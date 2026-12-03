import { test } from "node:test"
import assert from "node:assert/strict"
import { APIErrorCode, APIResponseError } from "@notionhq/client"
import { appendBlocks, clearChildren, createThrottle, isRetryable, uploadFile } from "./notion"

const noSleep = async () => {}
const para = (t: string, children?: any[]) => ({
  object: "block", type: "paragraph",
  paragraph: { rich_text: [{ type: "text", text: { content: t } }], ...(children ? { children } : {}) },
})
const rateLimited = () =>
  new APIResponseError({ code: APIErrorCode.RateLimited, status: 429, message: "slow down", headers: {}, rawBodyText: "" } as any)

function fakeApi() {
  const calls: { parent: string; children: any[] }[] = []
  let id = 0
  const api: any = {
    blocks: {
      children: {
        append: async ({ block_id, children }: any) => {
          calls.push({ parent: block_id, children })
          return { results: children.map(() => ({ id: `b${id++}` })) }
        },
        list: async () => ({ results: [{ id: "old1" }, { id: "old2" }], has_more: false, next_cursor: null }),
      },
      delete: async ({ block_id }: any) => { calls.push({ parent: `delete:${block_id}`, children: [] }) },
    },
  }
  return { api, calls }
}

test("throttle retries rate-limited calls then succeeds", async () => {
  const run = createThrottle({ minIntervalMs: 0, sleep: noSleep })
  let attempts = 0
  const value = await run(async () => {
    if (++attempts < 3) throw rateLimited()
    return "ok"
  })
  assert.equal(value, "ok")
  assert.equal(attempts, 3)
})

test("throttle does not retry validation errors", async () => {
  const run = createThrottle({ minIntervalMs: 0, sleep: noSleep })
  let attempts = 0
  const err = new APIResponseError({ code: APIErrorCode.ValidationError, status: 400, message: "bad", headers: {}, rawBodyText: "" } as any)
  await assert.rejects(run(async () => { attempts++; throw err }))
  assert.equal(attempts, 1)
  assert.equal(isRetryable(err), false)
})

test("appendBlocks sends chunks of 100 and nests children in later calls", async () => {
  const { api, calls } = fakeApi()
  const run = createThrottle({ minIntervalMs: 0, sleep: noSleep })
  const blocks = Array.from({ length: 150 }, (_, i) => para(`p${i}`))
  blocks[120] = para("parent", [para("child", [para("grandchild")])])
  await appendBlocks(api, run, "page", blocks)
  assert.equal(calls[0].parent, "page")
  assert.equal(calls[0].children.length, 100)
  assert.equal(calls[1].children.length, 50)
  assert.equal(calls[1].children[20].paragraph.children, undefined)
  assert.equal(calls[2].parent, "b120")
  assert.equal(calls[2].children[0].paragraph.children, undefined)
  assert.equal(calls[3].parent, "b150")
  assert.equal(calls.length, 4)
})

test("appendBlocks keeps table rows inline", async () => {
  const { api, calls } = fakeApi()
  const table = { object: "block", type: "table", table: { table_width: 1, has_column_header: true, has_row_header: false, children: [{ type: "table_row", table_row: { cells: [[]] } }] } }
  await appendBlocks(api, createThrottle({ minIntervalMs: 0, sleep: noSleep }), "page", [table])
  assert.equal(calls.length, 1)
  assert.equal(calls[0].children[0].table.children.length, 1)
})

test("clearChildren deletes every child block", async () => {
  const { api, calls } = fakeApi()
  await clearChildren(api, createThrottle({ minIntervalMs: 0, sleep: noSleep }), "page")
  assert.deepEqual(calls.map((c) => c.parent), ["delete:old1", "delete:old2"])
})

test("writes that create something are retried only when Notion surely rejected them", async () => {
  const run = createThrottle({ minIntervalMs: 0, sleep: noSleep })
  const serverError = new APIResponseError({ code: APIErrorCode.InternalServerError, status: 500, message: "x", headers: {}, rawBodyText: "" } as any)
  let attempts = 0
  await assert.rejects(run(async () => { attempts++; throw serverError }, { idempotent: false }))
  assert.equal(attempts, 1)
  attempts = 0
  const value = await run(async () => {
    if (++attempts < 2) throw rateLimited()
    return "ok"
  }, { idempotent: false })
  assert.equal(value, "ok")
})

test("appendBlocks marks its appends as non-idempotent", async () => {
  const { api } = fakeApi()
  const seen: (boolean | undefined)[] = []
  const run: any = (fn: () => Promise<unknown>, options?: { idempotent?: boolean }) => {
    seen.push(options?.idempotent)
    return fn()
  }
  await appendBlocks(api, run, "page", [para("a", [para("b")])])
  assert.deepEqual(seen, [false, false])
})

test("column lists are created together with their columns", async () => {
  const { api, calls } = fakeApi()
  const run = createThrottle({ minIntervalMs: 0, sleep: noSleep })
  const columns = {
    object: "block", type: "column_list",
    column_list: { children: [
      { object: "block", type: "column", column: { children: [para("left")] } },
      { object: "block", type: "column", column: { children: [para("right")] } },
    ] },
  }
  await appendBlocks(api, run, "page", [columns as any])
  assert.equal(calls.length, 1)
  assert.equal(calls[0].children[0].column_list.children.length, 2)
})

// A fake that keeps the created tree, like Notion: append returns only the
// top-level ids, and list returns a block's children. It rejects a request
// nested deeper than two levels, as Notion does.
function treeApi() {
  const children = new Map<string, string[]>()
  const types = new Map<string, string>()
  let n = 0
  const depth = (b: any): number => {
    const kids = b[b.type]?.children ?? []
    return kids.length ? 1 + Math.max(...kids.map(depth)) : 0
  }
  const create = (parent: string, b: any): string => {
    const id = `n${n++}`
    types.set(id, b.type)
    children.set(parent, [...(children.get(parent) ?? []), id])
    for (const kid of b[b.type]?.children ?? []) create(id, kid)
    return id
  }
  const api: any = {
    blocks: {
      children: {
        append: async ({ block_id, children: kids }: any) => {
          if (kids.length > 100) throw new Error("over 100 children")
          for (const k of kids) if (depth(k) > 2) throw new Error("nested too deep")
          for (const k of kids) if ((k[k.type]?.children ?? []).length > 100) throw new Error("over 100 inline children")
          return { results: kids.map((k: any) => ({ id: create(block_id, k) })) }
        },
        list: async ({ block_id }: any) => ({ results: (children.get(block_id) ?? []).map((id) => ({ id })), has_more: false, next_cursor: null }),
      },
    },
  }
  const count = (id: string): number => (children.get(id) ?? []).reduce((s, c) => s + 1 + count(c), 0)
  return { api, count, children, types }
}

test("columns holding nested blocks are created without exceeding the nesting limit", async () => {
  const { api, count } = treeApi()
  const run = createThrottle({ minIntervalMs: 0, sleep: noSleep })
  const nested = { object: "block", type: "bulleted_list_item", bulleted_list_item: { rich_text: [], children: [para("deep", [para("deeper")])] } }
  const columns = {
    object: "block", type: "column_list",
    column_list: { children: [
      { object: "block", type: "column", column: { children: [nested] } },
      { object: "block", type: "column", column: { children: [para("right")] } },
    ] },
  }
  await appendBlocks(api, run, "page", [columns as any])
  // column_list, 2 columns, bullet, deep, deeper, right
  assert.equal(count("page"), 7)
})

test("a table with more than 100 rows is created in parts", async () => {
  const { api, count } = treeApi()
  const run = createThrottle({ minIntervalMs: 0, sleep: noSleep })
  const row = { object: "block", type: "table_row", table_row: { cells: [[]] } }
  const table = { object: "block", type: "table", table: { table_width: 1, has_column_header: false, has_row_header: false, children: Array(250).fill(row) } }
  await appendBlocks(api, run, "page", [table as any])
  assert.equal(count("page"), 251)
})

function uploadApi() {
  const calls: { op: string; args: any }[] = []
  const api: any = {
    fileUploads: {
      create: async (args: any) => (calls.push({ op: "create", args }), { id: "up1" }),
      send: async (args: any) => (calls.push({ op: "send", args }), {}),
      complete: async (args: any) => (calls.push({ op: "complete", args }), {}),
    },
  }
  return { api, calls }
}

test("a small file is uploaded in one part", async () => {
  const { api, calls } = uploadApi()
  const run = createThrottle({ minIntervalMs: 0, sleep: noSleep })
  const id = await uploadFile(api, run, { filename: "a.png", contentType: "image/png", data: Buffer.alloc(1000) })
  assert.equal(id, "up1")
  assert.deepEqual(calls.map((c) => c.op), ["create", "send"])
  assert.equal(calls[0].args.mode, "single_part")
})

test("a file over 20MB is uploaded in 10MB parts", async () => {
  const { api, calls } = uploadApi()
  const run = createThrottle({ minIntervalMs: 0, sleep: noSleep })
  const size = 25 * 1024 * 1024
  await uploadFile(api, run, { filename: "v.mp4", contentType: "video/mp4", data: Buffer.alloc(size) })
  assert.deepEqual(calls.map((c) => c.op), ["create", "send", "send", "send", "complete"])
  assert.equal(calls[0].args.mode, "multi_part")
  assert.equal(calls[0].args.number_of_parts, 3)
  const sends = calls.filter((c) => c.op === "send")
  assert.deepEqual(sends.map((c) => c.args.part_number), ["1", "2", "3"])
  const sizes = await Promise.all(sends.map((c) => c.args.file.data.arrayBuffer().then((b: ArrayBuffer) => b.byteLength)))
  assert.equal(sizes.reduce((a: number, b: number) => a + b, 0), size)
  assert.deepEqual(calls[4].args, { file_upload_id: "up1" })
})
