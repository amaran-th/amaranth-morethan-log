import fs from "node:fs"
import path from "node:path"
import { spawn } from "node:child_process"
import { tagSignature } from "./richText"
import type { Segment } from "./segments"

// Translation runs through Claude Code's headless mode (`claude -p`), so it is
// billed to the logged-in Claude subscription rather than an API key.

export class UsageLimitError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "UsageLimitError"
  }
}

export type ClaudeUsage = { inputTokens: number; outputTokens: number; calls: number }
export type ClaudeExec = (args: string[], stdin: string) => Promise<{ stdout: string; stderr?: string; code: number }>

const SCHEMA = JSON.stringify({
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "string" }, text: { type: "string" } },
        required: ["id", "text"],
      },
    },
  },
  required: ["items"],
})

const USAGE_LIMIT = /usage limit|limit reached|rate limit|out of (extra )?usage/i

export const defaultExec: ClaudeExec = (args, stdin) =>
  new Promise((resolve) => {
    const child = spawn("claude", args, { stdio: ["pipe", "pipe", "pipe"] })
    let stdout = ""
    let stderr = ""
    child.stdout.on("data", (d) => (stdout += d))
    child.stderr.on("data", (d) => (stderr += d))
    child.on("error", (err) => resolve({ stdout, stderr: `${stderr}${err.message}`, code: 1 }))
    child.on("close", (code) => resolve({ stdout, stderr, code: code ?? 1 }))
    child.stdin.end(stdin)
  })

export function buildPrompt(): string {
  const prompt = fs.readFileSync(path.join(__dirname, "prompt.md"), "utf8")
  const glossary = JSON.parse(fs.readFileSync(path.join(__dirname, "glossary.json"), "utf8"))
  const lines = Object.entries(glossary).map(([ko, en]) => `- ${ko} → ${en}`)
  return `${prompt}${lines.join("\n")}\n`
}

function batches(segments: Segment[], maxChars: number): Segment[][] {
  const out: Segment[][] = []
  let current: Segment[] = []
  let size = 0
  for (const seg of segments) {
    if (current.length && size + seg.text.length > maxChars) {
      out.push(current)
      current = []
      size = 0
    }
    current.push(seg)
    size += seg.text.length
  }
  if (current.length) out.push(current)
  return out
}

type CallResult = { items: { id: string; text: string }[]; usage: { input: number; output: number } }

async function callOnce(exec: ClaudeExec, args: string[], batch: Segment[]): Promise<CallResult> {
  const { stdout, stderr = "", code } = await exec(args, JSON.stringify(batch))
  let parsed: any
  try {
    parsed = JSON.parse(stdout)
  } catch {
    if (USAGE_LIMIT.test(stdout + stderr)) throw new UsageLimitError((stdout + stderr).trim())
    throw new Error(`claude returned no JSON (exit ${code}): ${(stderr || stdout).slice(0, 500)}`)
  }
  const message = `${parsed.result ?? ""} ${stderr}`
  if (parsed.is_error || code !== 0) {
    if (USAGE_LIMIT.test(message)) throw new UsageLimitError(message.trim())
    throw new Error(`claude failed (exit ${code}): ${message.trim().slice(0, 500)}`)
  }
  const u = parsed.usage ?? {}
  return {
    items: parsed.structured_output?.items ?? [],
    usage: {
      input: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
      output: u.output_tokens ?? 0,
    },
  }
}

// Ids whose translation is missing or whose formatting tags differ from the
// source segment.
function invalidIds(batch: Segment[], items: { id: string; text: string }[]): string[] {
  const got = new Map(items.map((i) => [i.id, i.text]))
  return batch
    .filter((seg) => {
      const text = got.get(seg.id)
      return typeof text !== "string" || tagSignature(text) !== tagSignature(seg.text)
    })
    .map((seg) => seg.id)
}

export async function translateSegments(
  segments: Segment[],
  opts: { exec?: ClaudeExec; maxChars?: number; retries?: number; model?: string } = {}
): Promise<{ translations: Map<string, string>; usage: ClaudeUsage }> {
  const exec = opts.exec ?? defaultExec
  const retries = opts.retries ?? 2
  const model = opts.model ?? process.env.TRANSLATE_MODEL ?? "opus"
  const translations = new Map<string, string>()
  const usage: ClaudeUsage = { inputTokens: 0, outputTokens: 0, calls: 0 }
  if (!segments.length) return { translations, usage }

  const args = ["-p", "--output-format", "json", "--json-schema", SCHEMA, "--model", model, "--tools", "", buildPrompt()]

  for (const batch of batches(segments, opts.maxChars ?? 8000)) {
    let lastError: Error | null = null
    let done = false
    for (let attempt = 0; attempt <= retries && !done; attempt++) {
      let result: CallResult
      try {
        result = await callOnce(exec, args, batch)
      } catch (err) {
        if (err instanceof UsageLimitError) throw err
        lastError = err as Error
        continue
      } finally {
        usage.calls++
      }
      usage.inputTokens += result.usage.input
      usage.outputTokens += result.usage.output
      const bad = invalidIds(batch, result.items)
      if (bad.length) {
        lastError = new Error(`translation validation failed: ${bad.join(", ")}`)
        continue
      }
      for (const item of result.items) translations.set(item.id, item.text)
      done = true
    }
    if (!done) throw lastError ?? new Error("translation failed")
  }
  return { translations, usage }
}
