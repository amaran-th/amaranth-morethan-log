import { UsageLimitError, type ClaudeUsage } from "./claude"
import { sourceHash } from "./hash"
import { decideAction } from "./plan"
import { extractSegments, rebuildBlocks, type Block, type Segment, type SourceBlock } from "./segments"
import { englishSlug } from "./slug"
import type { DbPost } from "./notionSource"
import type { PostResult } from "./notify"

export type PageInput = { source: DbPost; title: string; summary: string; hash: string; blocks: Block[] }

// Everything that touches Notion, Claude or the site, injected so the flow can
// be tested without them (index.ts wires the real ones).
export type Deps = {
  site: string
  getPost: (id: string) => Promise<DbPost>
  listPosts: () => Promise<DbPost[]>
  // withUploads: re-upload Notion-hosted files so the blocks can be copied.
  fetchTree: (id: string, withUploads: boolean) => Promise<SourceBlock[]>
  translate: (segments: Segment[]) => Promise<{ translations: Map<string, string>; usage: ClaudeUsage; fallbacks?: string[] }>
  createPage: (input: PageInput & { slug: string }) => Promise<string>
  overwritePage: (id: string, input: PageInput) => Promise<void>
  revalidate: (paths: string[]) => Promise<void>
  sleep: (ms: number) => Promise<void>
  // English names of tags, categories and series (src/libs/i18n/labels.json).
  labels?: () => Record<string, string>
  saveLabels?: (entries: Record<string, string>) => void
  log: (msg: string) => void
}

export type Skipped = { kind: "skipped"; title: string; reason: string }

// Notion applies the publish button's property edits a moment after its webhook
// fires; wait this long for the post to read as Public.
const PUBLIC_WAIT_TRIES = 6
const PUBLIC_WAIT_MS = 10_000

const pathOf = (lang: "ko" | "en", slug: string) =>
  lang === "en" ? `/en/${encodeURIComponent(slug)}` : `/${encodeURIComponent(slug)}`
const sameId = (a?: string, b?: string) => !!a && !!b && a.replace(/-/g, "") === b.replace(/-/g, "")
const isPublished = (p: DbPost) => p.status === "Public" && p.slug.trim() !== ""
const LABEL_PREFIX = "__label:"
const HANGUL = /[가-힣]/

// The post's tags, category and series that still lack an English name.
function missingLabels(source: DbPost, known: Record<string, string>): string[] {
  const names = [...source.tags, source.category, source.series].filter((n): n is string => !!n)
  return [...new Set(names)].filter((n) => HANGUL.test(n) && !known[n])
}

export async function translatePost(
  deps: Deps,
  sourceId: string,
  opts: { force: boolean; waitForPublic: boolean; dryRun?: boolean; posts?: DbPost[]; taken?: Set<string> }
): Promise<PostResult | Skipped> {
  let source = await deps.getPost(sourceId)
  if (source.lang === "en") return { kind: "skipped", title: source.title, reason: "english page, nothing to translate" }
  if (opts.waitForPublic) {
    for (let i = 0; i < PUBLIC_WAIT_TRIES && !isPublished(source); i++) {
      await deps.sleep(PUBLIC_WAIT_MS)
      source = await deps.getPost(sourceId)
    }
  }
  if (!isPublished(source)) return { kind: "skipped", title: source.title, reason: `not published (status ${source.status})` }

  const koUrl = `${deps.site}${pathOf("ko", source.slug)}`
  let usage: ClaudeUsage | undefined
  // Any failure below ends this post only; a batch run goes on with the rest.
  try {
    const posts = opts.posts ?? (await deps.listPosts())
    const existing = posts.find((p) => p.lang === "en" && sameId(p.sourceId, source.id))
    const blocks = await deps.fetchTree(source.id, false)
    const hash = sourceHash({ title: source.title, summary: source.summary, blocks })
    const action = decideAction({ existing, hash, force: opts.force })
    if (opts.dryRun) return { kind: "skipped", title: source.title, reason: `dry run: would ${action}` }
    if (action === "skip-unchanged") return { kind: "skipped", title: source.title, reason: "unchanged" }
    if (action === "skip-manual-edit") {
      return { kind: "skipped", title: source.title, reason: "english page was edited by hand; rerun with --force to overwrite" }
    }

    const { segments, skipped } = extractSegments(blocks)
    const meta: Segment[] = [{ id: "__title", text: source.title }]
    if (source.summary.trim()) meta.push({ id: "__summary", text: source.summary })
    const labelNames = deps.labels ? missingLabels(source, deps.labels()) : []
    const labelSegments = labelNames.map((name) => ({ id: `${LABEL_PREFIX}${name}`, text: name }))
    const result = await deps.translate([...meta, ...labelSegments, ...segments])
    usage = result.usage
    const { translations } = result
    const newLabels = Object.fromEntries(
      labelNames.flatMap((name) => {
        const en = translations.get(`${LABEL_PREFIX}${name}`)
        return en ? [[name, en.trim()]] : []
      })
    )
    const input: PageInput = {
      source,
      title: translations.get("__title") ?? source.title,
      summary: translations.get("__summary") ?? "",
      hash,
      blocks: rebuildBlocks(await deps.fetchTree(source.id, true), translations),
    }

    let slug: string
    if (existing) {
      slug = existing.slug
      await deps.overwritePage(existing.id, input)
    } else {
      const taken = opts.taken ?? new Set(posts.map((p) => p.slug))
      slug = englishSlug(input.title, taken)
      taken.add(slug)
      await deps.createPage({ ...input, slug })
    }
    if (Object.keys(newLabels).length) deps.saveLabels?.(newLabels)
    await deps.revalidate([pathOf("en", slug), pathOf("ko", source.slug), "/en", "/"])
    return {
      kind: existing ? "updated" : "created",
      title: source.title,
      koUrl,
      enUrl: `${deps.site}${pathOf("en", slug)}`,
      usage,
      skippedBlocks: skipped.length,
      fallbackSegments: result.fallbacks?.length ?? 0,
    }
  } catch (err) {
    if (err instanceof UsageLimitError) return { kind: "limit", title: source.title, koUrl, error: err.message }
    return { kind: "failed", title: source.title, koUrl, usage, error: (err as Error).message }
  }
}

const dateOf = (p: DbPost) => Date.parse(p.date ?? p.lastEditedTime) || 0

// Translates every public Korean post whose translation is missing or stale,
// newest first. After a usage limit no new post is started; the posts left are
// counted in `remaining` and a rerun picks them up.
export async function translateAll(
  deps: Deps,
  opts: { force: boolean; concurrency: number; limit?: number; dryRun?: boolean }
): Promise<{ results: PostResult[]; skipped: Skipped[]; remaining: number }> {
  const posts = await deps.listPosts()
  const taken = new Set(posts.map((p) => p.slug))
  const targets = posts
    .filter((p) => p.lang === "ko" && p.type === "Post" && isPublished(p))
    .sort((a, b) => dateOf(b) - dateOf(a))

  const results: PostResult[] = []
  const skipped: Skipped[] = []
  let next = 0
  let inFlight = 0
  let finished = 0
  let stopped = false
  const canStart = () =>
    !stopped && next < targets.length && (opts.limit === undefined || results.length + inFlight < opts.limit)

  const worker = async () => {
    while (canStart()) {
      const target = targets[next++]
      inFlight++
      const result = await translatePost(deps, target.id, { force: opts.force, waitForPublic: false, dryRun: opts.dryRun, posts, taken })
      inFlight--
      finished++
      if (result.kind === "skipped") {
        skipped.push(result)
        deps.log(`- ${result.title}: ${result.reason}`)
        continue
      }
      results.push(result)
      deps.log(`- ${result.title}: ${result.kind}${result.error ? ` (${result.error})` : ""}`)
      if (result.kind === "limit") stopped = true
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency) }, worker))
  const limited = results.filter((r) => r.kind === "limit").length
  return { results, skipped, remaining: targets.length - finished + limited }
}
