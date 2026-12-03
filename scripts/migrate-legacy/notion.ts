import { APIErrorCode, APIResponseError, Client } from "@notionhq/client"
import type { Block } from "./blocks"
import type { LoadedFile } from "./images"

// A write that creates something (a page, appended blocks) is not idempotent:
// after a timeout or 5xx Notion may already have applied it, and retrying would
// duplicate it. Such calls pass { idempotent: false } and are retried only on
// a rate limit, which Notion rejects before applying.
export type RunOptions = { idempotent?: boolean }
export type Run = <T>(fn: () => Promise<T>, options?: RunOptions) => Promise<T>
export type NotionApi = Pick<Client, "blocks" | "pages" | "fileUploads" | "databases">

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export function isRetryable(err: unknown): boolean {
  if (APIResponseError.isAPIResponseError(err)) {
    return err.code === APIErrorCode.RateLimited || err.code === APIErrorCode.ConflictError || err.status >= 500
  }
  return (err as { code?: string })?.code === "notionhq_client_request_timeout"
}

// Notion allows ~3 requests/second on average. Run every call through one
// serial queue and back off exponentially on rate limits and transient errors.
export function createThrottle({
  minIntervalMs = 350, maxRetries = 6, baseDelayMs = 1000, sleep = defaultSleep,
}: { minIntervalMs?: number; maxRetries?: number; baseDelayMs?: number; sleep?: (ms: number) => Promise<void> } = {}): Run {
  let last = 0
  let chain: Promise<unknown> = Promise.resolve()
  return <T>(fn: () => Promise<T>, { idempotent = true }: RunOptions = {}) => {
    const task = chain.then(async () => {
      for (let attempt = 0; ; attempt++) {
        const wait = last + minIntervalMs - Date.now()
        if (wait > 0) await sleep(wait)
        last = Date.now()
        try {
          return await fn()
        } catch (err) {
          const retryable = idempotent
            ? isRetryable(err)
            : APIResponseError.isAPIResponseError(err) && err.code === APIErrorCode.RateLimited
          if (attempt >= maxRetries || !retryable) throw err
          await sleep(baseDelayMs * 2 ** attempt)
        }
      }
    })
    chain = task.catch(() => undefined)
    return task
  }
}

// Notion accepts at most 100 children per request and two levels of nesting.
// Tables must be created with their rows and column lists with their columns;
// every other block is created bare and gets its children appended in a
// follow-up call. A column list is created with its columns holding only
// their first-level blocks (bare, at most 100); the rest of each column is
// filled in afterwards through the ids Notion assigned.
const INLINE_CHILDREN = new Set(["table", "column_list"])
const MAX_CHILDREN = 100

const childrenOf = (b: Block): Block[] => b[b.type]?.children ?? []
const withChildren = (b: Block, children: Block[] | undefined): Block => {
  const { children: _drop, ...rest } = b[b.type]
  return { ...b, [b.type]: children ? { ...rest, children } : rest }
}

function forCreate(b: Block): Block {
  if (!b[b.type]?.children) return b
  if (b.type === "table") return withChildren(b, childrenOf(b).slice(0, MAX_CHILDREN))
  if (b.type === "column_list") {
    return withChildren(b, childrenOf(b).map((col) => withChildren(col, childrenOf(col).slice(0, MAX_CHILDREN).map(bare))))
  }
  return withChildren(b, undefined)
}

// A block inside a column: tables keep their rows (Notion requires them), all
// else is created without children.
const bare = (b: Block): Block => (b.type === "table" ? forCreate(b) : b[b.type]?.children ? withChildren(b, undefined) : b)

async function listChildIds(api: NotionApi, run: Run, blockId: string): Promise<string[]> {
  const ids: string[] = []
  let cursor: string | undefined
  do {
    const res = await run(() => api.blocks.children.list({ block_id: blockId, start_cursor: cursor }))
    ids.push(...res.results.map((b) => b.id))
    cursor = res.has_more ? res.next_cursor ?? undefined : undefined
  } while (cursor)
  return ids
}

// Appends what forCreate left out of a block Notion just created as `id`.
async function appendRest(api: NotionApi, run: Run, id: string, block: Block): Promise<void> {
  const children = childrenOf(block)
  if (!children.length) return
  if (block.type === "table") {
    if (children.length > MAX_CHILDREN) await appendBlocks(api, run, id, children.slice(MAX_CHILDREN))
    return
  }
  if (block.type !== "column_list") return appendBlocks(api, run, id, children)
  const columnIds = await listChildIds(api, run, id)
  for (let c = 0; c < children.length; c++) {
    const inColumn = childrenOf(children[c])
    const created = inColumn.slice(0, MAX_CHILDREN)
    const ids = await listChildIds(api, run, columnIds[c])
    for (let k = 0; k < created.length; k++) {
      if (created[k].type !== "table") await appendRest(api, run, ids[k], created[k])
    }
    if (inColumn.length > MAX_CHILDREN) await appendBlocks(api, run, columnIds[c], inColumn.slice(MAX_CHILDREN))
  }
}

export async function appendBlocks(api: NotionApi, run: Run, parentId: string, blocks: Block[]): Promise<void> {
  for (let i = 0; i < blocks.length; i += MAX_CHILDREN) {
    const chunk = blocks.slice(i, i + MAX_CHILDREN)
    const res = await run(
      () => api.blocks.children.append({ block_id: parentId, children: chunk.map(forCreate) as any }),
      { idempotent: false }
    )
    if (res.results.length !== chunk.length) {
      throw new Error(`Notion returned ${res.results.length} blocks for ${chunk.length} appended`)
    }
    for (let j = 0; j < chunk.length; j++) await appendRest(api, run, res.results[j].id, chunk[j])
  }
}

export async function clearChildren(api: NotionApi, run: Run, blockId: string): Promise<void> {
  const ids = await listChildIds(api, run, blockId)
  for (const id of ids) await run(() => api.blocks.delete({ block_id: id }))
}

// Notion takes up to 20MB in one request; larger files go up in 10MB parts.
const SINGLE_PART_MAX = 20 * 1024 * 1024
const PART_SIZE = 10 * 1024 * 1024

export async function uploadFile(api: NotionApi, run: Run, file: LoadedFile): Promise<string> {
  const blob = (data: Buffer) => new Blob([data], { type: file.contentType })
  if (file.data.length <= SINGLE_PART_MAX) {
    const created = await run(() =>
      api.fileUploads.create({ mode: "single_part", filename: file.filename, content_type: file.contentType })
    )
    await run(() =>
      api.fileUploads.send({ file_upload_id: created.id, file: { filename: file.filename, data: blob(file.data) } })
    )
    return created.id
  }
  const parts = Math.ceil(file.data.length / PART_SIZE)
  const created = await run(() =>
    api.fileUploads.create({
      mode: "multi_part", filename: file.filename, content_type: file.contentType, number_of_parts: parts,
    })
  )
  for (let i = 0; i < parts; i++) {
    const data = blob(file.data.subarray(i * PART_SIZE, (i + 1) * PART_SIZE))
    await run(() =>
      api.fileUploads.send({
        file_upload_id: created.id, part_number: String(i + 1), file: { filename: file.filename, data },
      })
    )
  }
  await run(() => api.fileUploads.complete({ file_upload_id: created.id }))
  return created.id
}

export async function listDatabasePages(api: NotionApi, run: Run, databaseId: string) {
  const pages: { id: string; slug: string; authorId?: string }[] = []
  let cursor: string | undefined
  do {
    const res: any = await run(() => api.databases.query({ database_id: databaseId, start_cursor: cursor }))
    for (const page of res.results) {
      const slug = (page.properties?.slug?.rich_text ?? []).map((t: any) => t.plain_text).join("")
      pages.push({ id: page.id, slug, authorId: page.properties?.author?.people?.[0]?.id })
    }
    cursor = res.has_more ? res.next_cursor ?? undefined : undefined
  } while (cursor)
  return pages
}

export async function ensureSeriesProperty(api: NotionApi, run: Run, databaseId: string): Promise<void> {
  const db: any = await run(() => api.databases.retrieve({ database_id: databaseId }))
  if (db.properties?.series) return
  await run(() => api.databases.update({ database_id: databaseId, properties: { series: { select: {} } } as any }))
}
