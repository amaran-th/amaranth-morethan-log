import { fromTagged, toTagged, type RichText } from "./richText"

// A block as the official API returns it, with its children fetched and
// attached (fetchBlockTree in notionSource.ts).
export type SourceBlock = { id: string; type: string; children?: SourceBlock[]; [key: string]: any }
// A block ready for blocks.children.append: no ids or timestamps, children
// nested under block[type].children.
export type Block = { type: string; [key: string]: any }
export type Segment = { id: string; text: string }

// Blocks the API cannot create, or that would not mean the same thing in a
// copy (a synced block or child page belongs to the original).
const SKIPPED = new Set([
  "child_page",
  "child_database",
  "link_to_page",
  "synced_block",
  "breadcrumb",
  "template",
  "link_preview",
  "unsupported",
])

// Block types whose rich_text is prose; code keeps its source untouched.
const PROSE = new Set([
  "paragraph",
  "heading_1",
  "heading_2",
  "heading_3",
  "bulleted_list_item",
  "numbered_list_item",
  "to_do",
  "toggle",
  "quote",
  "callout",
])

// Fields under block[type] that hold rich text to translate, per block.
function textFields(block: SourceBlock): { key: string; rt: RichText }[] {
  const payload = block[block.type] ?? {}
  const fields: { key: string; rt: RichText }[] = []
  if (PROSE.has(block.type)) fields.push({ key: `${block.id}:rich_text`, rt: payload.rich_text })
  if (block.type === "table_row") {
    payload.cells.forEach((cell: RichText, i: number) => fields.push({ key: `${block.id}:cell:${i}`, rt: cell }))
  }
  if (Array.isArray(payload.caption)) fields.push({ key: `${block.id}:caption`, rt: payload.caption })
  return fields
}

export function extractSegments(blocks: SourceBlock[]): { segments: Segment[]; skipped: { id: string; type: string }[] } {
  const segments: Segment[] = []
  const skipped: { id: string; type: string }[] = []
  const walk = (list: SourceBlock[]) => {
    for (const block of list) {
      if (SKIPPED.has(block.type)) {
        skipped.push({ id: block.id, type: block.type })
        continue
      }
      for (const { key, rt } of textFields(block)) {
        const { text } = toTagged(rt)
        if (text.trim()) segments.push({ id: key, text })
      }
      walk(block.children ?? [])
    }
  }
  walk(blocks)
  return { segments, skipped }
}

// Rich text rebuilt from its tagged form, translated when a translation
// exists. Rebuilding untranslated text too drops the read-only fields
// (plain_text, href, mention payloads) that the create API rejects.
function rebuiltText(key: string, rt: RichText, translations: Map<string, string>): RichText {
  const tagged = toTagged(rt)
  return fromTagged(translations.get(key) ?? tagged.text, tagged)
}

// Fields the create API accepts, per block type. Reads also return read-only
// fields (table.merged_cells) and nulls for unset ones (paragraph.icon), which
// the create API rejects.
const PROSE_FIELDS = ["rich_text", "color"]
const MEDIA_FIELDS = ["type", "external", "file_upload", "caption"]
const CREATE_FIELDS: Record<string, string[]> = {
  paragraph: PROSE_FIELDS,
  heading_1: [...PROSE_FIELDS, "is_toggleable"],
  heading_2: [...PROSE_FIELDS, "is_toggleable"],
  heading_3: [...PROSE_FIELDS, "is_toggleable"],
  bulleted_list_item: PROSE_FIELDS,
  numbered_list_item: PROSE_FIELDS,
  to_do: [...PROSE_FIELDS, "checked"],
  toggle: PROSE_FIELDS,
  quote: PROSE_FIELDS,
  callout: [...PROSE_FIELDS, "icon"],
  code: ["rich_text", "caption", "language"],
  equation: ["expression"],
  divider: [],
  table_of_contents: ["color"],
  table: ["table_width", "has_column_header", "has_row_header"],
  table_row: ["cells"],
  column_list: [],
  column: ["width_ratio"],
  bookmark: ["url", "caption"],
  embed: ["url", "caption"],
  image: MEDIA_FIELDS,
  video: MEDIA_FIELDS,
  file: [...MEDIA_FIELDS, "name"],
  pdf: MEDIA_FIELDS,
  audio: MEDIA_FIELDS,
}

function creatable(block: SourceBlock): any {
  const payload = block[block.type] ?? {}
  const fields = CREATE_FIELDS[block.type] ?? Object.keys(payload)
  return Object.fromEntries(fields.filter((f) => payload[f] !== undefined && payload[f] !== null).map((f) => [f, payload[f]]))
}

export function rebuildBlocks(blocks: SourceBlock[], translations: Map<string, string>): Block[] {
  const out: Block[] = []
  for (const block of blocks) {
    if (SKIPPED.has(block.type)) continue
    const payload = creatable(block)
    if (PROSE.has(block.type)) payload.rich_text = rebuiltText(`${block.id}:rich_text`, payload.rich_text, translations)
    if (block.type === "table_row") {
      payload.cells = payload.cells.map((cell: RichText, i: number) => rebuiltText(`${block.id}:cell:${i}`, cell, translations))
    }
    if (Array.isArray(payload.caption)) payload.caption = rebuiltText(`${block.id}:caption`, payload.caption, translations)
    if (block.type === "code") payload.rich_text = rebuiltText(`${block.id}:code`, payload.rich_text, new Map())
    // The API creates callouts only with an emoji or external icon.
    if (block.type === "callout" && payload.icon?.type !== "emoji") delete payload.icon
    const children = rebuildBlocks(block.children ?? [], translations)
    if (children.length) payload.children = children
    out.push({ object: "block", type: block.type, [block.type]: payload })
  }
  return out
}
