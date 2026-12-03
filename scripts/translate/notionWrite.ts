import { appendBlocks, clearChildren, uploadFile, type NotionApi, type Run } from "../migrate-legacy/notion"
import type { Block } from "./segments"
import type { DbPost, FetchFile } from "./notionSource"

// Rich text values for properties; Notion caps each item at 2000 characters.
const richText = (s: string) => {
  const out = []
  for (let i = 0; i < s.length; i += 2000) out.push({ type: "text", text: { content: s.slice(i, i + 2000) } })
  return out
}
const selectOf = (name?: string) => (name ? { select: { name } } : { select: null })

// Notion-hosted thumbnails come back with expiring URLs; upload them again.
async function copyThumbnail(api: NotionApi, run: Run, files: any[], fetchFile?: FetchFile) {
  const out = []
  for (const f of files) {
    if (f.type === "external") out.push({ name: f.name, type: "external", external: { url: f.external.url } })
    else if (f.type === "file" && fetchFile) {
      const id = await uploadFile(api, run, await fetchFile(f.file.url))
      out.push({ name: f.name, type: "file_upload", file_upload: { id } })
    }
  }
  return out
}

// Properties the English page mirrors from its Korean original.
async function mirrored(api: NotionApi, run: Run, source: DbPost, fetchFile?: FetchFile) {
  return {
    date: source.date ? { date: { start: source.date } } : { date: null },
    type: selectOf(source.type),
    category: selectOf(source.category),
    tags: { multi_select: source.tags.map((name) => ({ name })) },
    series: selectOf(source.series),
    author: { people: source.authorIds.map((id) => ({ id })) },
    thumbnail: { files: await copyThumbnail(api, run, source.thumbnail, fetchFile) },
  }
}

const finished = (hash: string) => ({
  sourceHash: { rich_text: richText(hash) },
  translatedAt: { date: { start: new Date().toISOString() } },
})

export type EnglishContent = {
  source: DbPost
  title: string
  summary: string
  hash: string
  blocks: Block[]
  fetchFile?: FetchFile
  publishStatus?: string
}

// The page stays Private until its content is complete; status, the hash and
// translatedAt are written together last, so an interrupted run leaves an
// unpublished page without a hash that the next run redoes.
export async function createEnglishPage(
  api: NotionApi,
  run: Run,
  dbId: string,
  input: EnglishContent & { slug: string }
): Promise<string> {
  const copied = await mirrored(api, run, input.source, input.fetchFile)
  const page: any = await run(
    () =>
      api.pages.create({
        parent: { database_id: dbId },
        properties: {
          title: { title: richText(input.title) },
          summary: { rich_text: richText(input.summary) },
          slug: { rich_text: richText(input.slug) },
          lang: { select: { name: "en" } },
          sourceId: { rich_text: richText(input.source.id) },
          status: { select: { name: "Private" } },
          ...copied,
        },
      } as any),
    { idempotent: false }
  )
  await appendBlocks(api, run, page.id, input.blocks)
  await run(() =>
    api.pages.update({
      page_id: page.id,
      properties: { status: { select: { name: input.publishStatus ?? "Public" } }, ...finished(input.hash) },
    } as any)
  )
  return page.id
}

// Replaces the English page's content in place; its id and slug (its URL)
// stay. The hash is cleared first so an interrupted run is redone.
export async function overwriteEnglishPage(api: NotionApi, run: Run, pageId: string, input: EnglishContent): Promise<void> {
  await run(() => api.pages.update({ page_id: pageId, properties: { sourceHash: { rich_text: [] } } } as any))
  // Tags, date and the rest follow the source, which may have changed them.
  const copied = await mirrored(api, run, input.source, input.fetchFile)
  await clearChildren(api, run, pageId)
  await appendBlocks(api, run, pageId, input.blocks)
  await run(() =>
    api.pages.update({
      page_id: pageId,
      properties: {
        ...copied,
        title: { title: richText(input.title) },
        summary: { rich_text: richText(input.summary) },
        // Also publishes a page whose first write was interrupted while Private.
        status: { select: { name: input.publishStatus ?? "Public" } },
        ...finished(input.hash),
      },
    } as any)
  )
}
