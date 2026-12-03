import { createHash } from "node:crypto"
import type { SourceBlock } from "./segments"

// Fields that change without the post's content changing.
const VOLATILE = new Set([
  "id",
  "object",
  "parent",
  "created_time",
  "last_edited_time",
  "created_by",
  "last_edited_by",
  "has_children",
  "archived",
  "in_trash",
  "request_id",
])
const MEDIA = new Set(["image", "file", "pdf", "video", "audio"])

function canonical(value: any): any {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .filter((k) => !VOLATILE.has(k))
        .sort()
        .map((k) => [k, canonical(value[k])])
    )
  }
  return value
}

// Notion-hosted files come back with a fresh signed URL on every read; the
// block id stands in for the file instead (replacing a file makes a new block).
function stable(block: SourceBlock): any {
  const payload = block[block.type]
  let replaced =
    MEDIA.has(block.type) && payload?.type === "file" ? { ...payload, file: { block: block.id } } : payload
  if (payload?.icon?.type === "file") replaced = { ...replaced, icon: { type: "file", block: block.id } }
  return { ...block, [block.type]: replaced, children: (block.children ?? []).map(stable) }
}

export function sourceHash(input: { title: string; summary: string; blocks: SourceBlock[] }): string {
  const json = JSON.stringify(canonical({ title: input.title, summary: input.summary, blocks: input.blocks.map(stable) }))
  return createHash("sha256").update(json).digest("hex")
}
