import fs from "node:fs"
import path from "node:path"
import { execFileSync } from "node:child_process"
import { Client } from "@notionhq/client"
import { createThrottle } from "../migrate-legacy/notion"
import { translateSegments } from "./claude"
import { defaultFetchFile, ensureSchema, fetchBlockTree, getDbPost, listDbPosts } from "./notionSource"
import { createEnglishPage, overwriteEnglishPage } from "./notionWrite"
import { formatComment, postComment, type PostResult } from "./notify"
import { revalidatePaths } from "./revalidate"
import { translateAll, translatePost, type Deps } from "./run"

const LABELS_FILE = path.join(__dirname, "../../src/libs/i18n/labels.json")

// Usage:
//   npm run translate -- --page <id> [--apply] [--force]
//   npm run translate -- --all [--apply] [--force] [--limit N] [--concurrency N]
// Without --apply it only reports what it would do.

const SITE = "https://amaran-th.vercel.app"
const DEFAULT_REPO = "amaran-th/amaranth-morethan-log"

type Args = { page?: string; all: boolean; apply: boolean; force: boolean; limit?: number; concurrency: number }

export function parseArgs(argv: string[]): Args {
  const args: Args = { all: false, apply: false, force: false, concurrency: 3 }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === "--page") args.page = argv[++i]
    else if (a === "--all") args.all = true
    else if (a === "--apply") args.apply = true
    else if (a === "--force") args.force = true
    else if (a === "--limit") args.limit = Number(argv[++i])
    else if (a === "--concurrency") args.concurrency = Number(argv[++i])
    else throw new Error(`unknown argument: ${a}`)
  }
  if (!args.page === !args.all) throw new Error("pass exactly one of --page <id> or --all")
  return args
}

function loadEnv() {
  const file = path.resolve(__dirname, "../../.env")
  if (fs.existsSync(file)) process.loadEnvFile(file)
}

function githubToken(): string | undefined {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN
  try {
    return execFileSync("gh", ["auth", "token"], { encoding: "utf8" }).trim() || undefined
  } catch {
    return undefined
  }
}

async function main() {
  loadEnv()
  const args = parseArgs(process.argv.slice(2))
  const token = process.env.NOTION_TOKEN
  const dbId = process.env.NOTION_PAGE_ID
  if (!token || !dbId) throw new Error("NOTION_TOKEN and NOTION_PAGE_ID must be set")

  const api = new Client({ auth: token })
  const run = createThrottle()
  if (args.apply) await ensureSchema(api, run, dbId)

  const secret = process.env.TOKEN_FOR_REVALIDATE
  const deps: Deps = {
    site: SITE,
    getPost: (id) => getDbPost(api, run, id),
    listPosts: () => listDbPosts(api, run, dbId),
    fetchTree: (id, withUploads) => fetchBlockTree(api, run, id, withUploads ? { fetchFile: defaultFetchFile } : {}),
    translate: (segments) => translateSegments(segments),
    // TRANSLATE_PUBLISH_STATUS=PublicOnDetail keeps new pages off the lists, for
    // trying the script before the site that filters by language is deployed.
    createPage: (input) =>
      createEnglishPage(api, run, dbId, {
        ...input,
        fetchFile: defaultFetchFile,
        publishStatus: process.env.TRANSLATE_PUBLISH_STATUS || "Public",
      }),
    overwritePage: (id, input) =>
      overwriteEnglishPage(api, run, id, { ...input, publishStatus: process.env.TRANSLATE_PUBLISH_STATUS || "Public" }),
    revalidate: async (paths) => {
      if (!secret) return console.warn("TOKEN_FOR_REVALIDATE is not set; the site updates on its next ISR refresh")
      await revalidatePaths(paths, { site: SITE, secret })
    },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    labels: () => JSON.parse(fs.readFileSync(LABELS_FILE, "utf8")),
    saveLabels: (entries) => {
      const merged = { ...JSON.parse(fs.readFileSync(LABELS_FILE, "utf8")), ...entries }
      const sorted = Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b)))
      fs.writeFileSync(LABELS_FILE, `${JSON.stringify(sorted, null, 2)}\n`)
      console.log(`new English names: ${Object.entries(entries).map(([k, v]) => `${k} → ${v}`).join(", ")}`)
    },
    log: (msg) => console.log(msg),
  }

  let results: PostResult[] = []
  let remaining: number | undefined
  // A failure outside any single post (reading the database, a missing page)
  // still gets reported in the log issue.
  try {
    if (args.page) {
      const result = await translatePost(deps, args.page, { force: args.force, waitForPublic: args.apply, dryRun: !args.apply })
      if (result.kind === "skipped") console.log(`${result.title}: ${result.reason}`)
      else results = [result]
    } else {
      const out = await translateAll(deps, { force: args.force, concurrency: args.concurrency, limit: args.limit, dryRun: !args.apply })
      results = out.results
      remaining = out.remaining
      console.log(`\n완료 ${results.filter((r) => r.kind === "created" || r.kind === "updated").length}편, 실패 ${results.filter((r) => r.kind === "failed").length}편, 남은 글 ${remaining}편`)
    }
  } catch (err) {
    console.error(err)
    if (args.apply) results.push({ kind: "failed", title: args.page ? `페이지 ${args.page}` : "일괄 번역", koUrl: SITE, error: (err as Error).message })
  }

  for (const r of results) {
    console.log(`${r.kind}: ${r.title}${r.enUrl ? ` → ${r.enUrl}` : ""}${r.error ? ` (${r.error})` : ""}`)
  }

  const body = formatComment(results, { runUrl: process.env.RUN_URL, remaining })
  if (body) {
    const gh = githubToken()
    if (!gh) console.warn("no GitHub token; skipped the notification comment")
    else {
      await postComment(body, { token: gh, repo: process.env.GITHUB_REPOSITORY ?? DEFAULT_REPO }).catch((err) =>
        console.warn(`notification failed: ${err.message}`)
      )
    }
  }
  if (results.some((r) => r.kind === "failed")) process.exitCode = 1
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
