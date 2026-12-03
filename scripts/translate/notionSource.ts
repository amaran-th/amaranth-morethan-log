import path from "node:path"
import { uploadFile, type NotionApi, type Run } from "../migrate-legacy/notion"
import type { LoadedFile } from "../migrate-legacy/images"
import type { SourceBlock } from "./segments"

export type DbPost = {
  id: string
  title: string
  summary: string
  slug: string
  status?: string
  type?: string
  lang: "ko" | "en"
  sourceId?: string
  sourceHash?: string
  translatedAt?: string
  lastEditedTime: string
  date?: string
  category?: string
  tags: string[]
  series?: string
  authorIds: string[]
  thumbnail: any[]
}

export type FetchFile = (url: string) => Promise<LoadedFile>

const text = (prop: any): string =>
  (prop?.title ?? prop?.rich_text ?? []).map((t: any) => t.plain_text ?? t.text?.content ?? "").join("")
const select = (prop: any): string | undefined => prop?.select?.name ?? undefined

export function parseDbPost(page: any): DbPost {
  const p = page.properties ?? {}
  return {
    id: page.id,
    title: text(p.title),
    summary: text(p.summary),
    slug: text(p.slug),
    status: select(p.status),
    type: select(p.type),
    lang: select(p.lang) === "en" ? "en" : "ko",
    sourceId: text(p.sourceId) || undefined,
    sourceHash: text(p.sourceHash),
    translatedAt: p.translatedAt?.date?.start ?? undefined,
    lastEditedTime: page.last_edited_time,
    date: p.date?.date?.start ?? undefined,
    category: select(p.category),
    tags: (p.tags?.multi_select ?? []).map((t: any) => t.name),
    series: select(p.series),
    authorIds: (p.author?.people ?? []).map((u: any) => u.id),
    thumbnail: p.thumbnail?.files ?? [],
  }
}

export async function ensureSchema(api: NotionApi, run: Run, dbId: string): Promise<void> {
  const db: any = await run(() => api.databases.retrieve({ database_id: dbId }))
  const wanted: Record<string, any> = {
    lang: { select: { options: [{ name: "ko" }, { name: "en" }] } },
    sourceId: { rich_text: {} },
    sourceHash: { rich_text: {} },
    translatedAt: { date: {} },
  }
  const missing = Object.fromEntries(Object.entries(wanted).filter(([name]) => !db.properties?.[name]))
  if (!Object.keys(missing).length) return
  await run(() => api.databases.update({ database_id: dbId, properties: missing } as any))
}

export async function listDbPosts(api: NotionApi, run: Run, dbId: string): Promise<DbPost[]> {
  const posts: DbPost[] = []
  let cursor: string | undefined
  do {
    const res: any = await run(() => api.databases.query({ database_id: dbId, start_cursor: cursor }))
    posts.push(...res.results.map(parseDbPost))
    cursor = res.has_more ? res.next_cursor ?? undefined : undefined
  } while (cursor)
  return posts
}

export async function getDbPost(api: NotionApi, run: Run, pageId: string): Promise<DbPost> {
  return parseDbPost(await run(() => api.pages.retrieve({ page_id: pageId })))
}

// Children of these belong to another page or to the original; the copy
// skips the block itself (segments.ts), so its children are never needed.
const NO_DESCENT = new Set(["child_page", "child_database", "synced_block", "link_to_page", "unsupported"])
const MEDIA = new Set(["image", "file", "pdf", "video", "audio"])

export const defaultFetchFile: FetchFile = async (url) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`download failed ${res.status}: ${url.split("?")[0]}`)
  const contentType = res.headers.get("content-type")?.split(";")[0] ?? "application/octet-stream"
  const filename = decodeURIComponent(path.basename(new URL(url).pathname)) || "file"
  return { filename, contentType, data: Buffer.from(await res.arrayBuffer()) }
}

// The page's blocks with children attached. With fetchFile, files hosted by
// Notion (whose URLs expire within the hour) are downloaded and uploaded again
// so a copy of the block can be created; without it, blocks come back as read.
export async function fetchBlockTree(
  api: NotionApi,
  run: Run,
  blockId: string,
  opts: { fetchFile?: FetchFile } = {}
): Promise<SourceBlock[]> {
  const blocks: SourceBlock[] = []
  let cursor: string | undefined
  do {
    const res: any = await run(() => api.blocks.children.list({ block_id: blockId, start_cursor: cursor }))
    blocks.push(...res.results)
    cursor = res.has_more ? res.next_cursor ?? undefined : undefined
  } while (cursor)

  for (const block of blocks) {
    const payload = block[block.type]
    if (opts.fetchFile && MEDIA.has(block.type) && payload?.type === "file") {
      const fileUploadId = await uploadFile(api, run, await opts.fetchFile(payload.file.url))
      block[block.type] = { type: "file_upload", file_upload: { id: fileUploadId }, caption: payload.caption ?? [] }
    }
    if (block.has_children && !NO_DESCENT.has(block.type)) {
      block.children = await fetchBlockTree(api, run, block.id, opts)
    }
  }
  return blocks
}
