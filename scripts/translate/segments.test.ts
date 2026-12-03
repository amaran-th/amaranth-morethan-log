import { test } from "node:test"
import assert from "node:assert/strict"
import { extractSegments, rebuildBlocks, type SourceBlock } from "./segments"

const rt = (content: string) => [
  { type: "text", text: { content, link: null }, annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: "default" }, plain_text: content },
]
const meta = { created_time: "t", last_edited_time: "t", created_by: {}, last_edited_by: {}, has_children: false, archived: false, in_trash: false, object: "block", parent: {} }
const para = (id: string, text: string, children?: SourceBlock[]): SourceBlock =>
  ({ ...meta, id, type: "paragraph", paragraph: { rich_text: rt(text), color: "default" }, ...(children ? { children, has_children: true } : {}) }) as any
const bullet = (id: string, text: string, children?: SourceBlock[]): SourceBlock =>
  ({ ...meta, id, type: "bulleted_list_item", bulleted_list_item: { rich_text: rt(text), color: "default" }, ...(children ? { children, has_children: true } : {}) }) as any
const table = (id: string, rows: string[][]): SourceBlock =>
  ({
    ...meta, id, type: "table", has_children: true,
    table: { table_width: rows[0].length, has_column_header: false, has_row_header: false },
    children: rows.map((cells, i) => ({ ...meta, id: `r${i}`, type: "table_row", table_row: { cells: cells.map(rt) } })),
  }) as any
const content = (b: any) => b[b.type].rich_text[0].text.content

test("extracts paragraph, nested list and table cells", () => {
  const { segments } = extractSegments([para("p1", "안녕"), bullet("l1", "항목", [para("p2", "자식")]), table("t1", [["가", "나"]])])
  assert.deepEqual(segments.map((s) => s.id), ["p1:rich_text", "l1:rich_text", "p2:rich_text", "r0:cell:0", "r0:cell:1"])
  assert.equal(segments[0].text, "안녕")
})

test("code block content is not translated but caption is", () => {
  const code: any = { ...meta, id: "c1", type: "code", code: { rich_text: rt("const a = 1 // 주석"), caption: rt("예시"), language: "javascript" } }
  const { segments } = extractSegments([code])
  assert.deepEqual(segments, [{ id: "c1:caption", text: "예시" }])
})

test("empty text makes no segment", () => {
  assert.deepEqual(extractSegments([para("p1", "")]).segments, [])
})

test("child_page is skipped and reported", () => {
  const { segments, skipped } = extractSegments([{ ...meta, id: "c1", type: "child_page", child_page: { title: "x" } } as any])
  assert.deepEqual(segments, [])
  assert.deepEqual(skipped, [{ id: "c1", type: "child_page" }])
})

test("rebuild replaces text, strips ids and keeps nesting", () => {
  const out = rebuildBlocks([bullet("l1", "항목", [para("p2", "자식")])], new Map([["l1:rich_text", "Item"], ["p2:rich_text", "Child"]]))
  assert.equal(out[0].id, undefined)
  assert.equal(out[0].created_time, undefined)
  assert.equal(content(out[0]), "Item")
  assert.equal(content(out[0].bulleted_list_item.children[0]), "Child")
})

test("rebuild keeps untranslated text and table rows inline", () => {
  const out = rebuildBlocks([para("p1", "그대로"), table("t1", [["가", "나"]])], new Map([["r0:cell:1", "B"]]))
  assert.equal(content(out[0]), "그대로")
  const cells = out[1].table.children[0].table_row.cells
  assert.equal(cells[0][0].text.content, "가")
  assert.equal(cells[1][0].text.content, "B")
})

test("rebuild drops skipped block types", () => {
  const out = rebuildBlocks([para("p1", "a"), { ...meta, id: "s1", type: "synced_block", synced_block: {} } as any], new Map())
  assert.deepEqual(out.map((b) => b.type), ["paragraph"])
})

test("callout keeps emoji icon and drops file icon", () => {
  const callout = (icon: any): any => ({ ...meta, id: "co", type: "callout", callout: { rich_text: rt("알림"), icon, color: "gray_background" } })
  assert.deepEqual(rebuildBlocks([callout({ type: "emoji", emoji: "💡" })], new Map())[0].callout.icon, { type: "emoji", emoji: "💡" })
  assert.equal(rebuildBlocks([callout({ type: "file", file: { url: "u" } })], new Map())[0].callout.icon, undefined)
})

test("image caption is translated and image payload kept", () => {
  const image: any = { ...meta, id: "i1", type: "image", image: { type: "external", external: { url: "https://x/y.png" }, caption: rt("그림") } }
  assert.deepEqual(extractSegments([image]).segments, [{ id: "i1:caption", text: "그림" }])
  const out = rebuildBlocks([image], new Map([["i1:caption", "Figure"]]))
  assert.equal(out[0].image.external.url, "https://x/y.png")
  assert.equal(out[0].image.caption[0].text.content, "Figure")
})

test("rebuild drops null fields the create API rejects", () => {
  const block: any = { ...meta, id: "p1", type: "paragraph", paragraph: { rich_text: rt("a"), color: "default", icon: null } }
  const out = rebuildBlocks([block], new Map())
  assert.equal("icon" in out[0].paragraph, false)
  assert.equal(out[0].paragraph.color, "default")
})

test("rebuild keeps only the fields the create API accepts", () => {
  const t: any = table("t1", [["a"]])
  t.table.merged_cells = []
  const out = rebuildBlocks([t], new Map())
  assert.deepEqual(Object.keys(out[0].table).sort(), ["children", "has_column_header", "has_row_header", "table_width"])
  const heading: any = { ...meta, id: "h", type: "heading_2", heading_2: { rich_text: rt("h"), color: "default", is_toggleable: false, extra: 1 } }
  assert.deepEqual(Object.keys(rebuildBlocks([heading], new Map())[0].heading_2).sort(), ["color", "is_toggleable", "rich_text"])
})
