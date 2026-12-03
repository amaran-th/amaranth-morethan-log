import { timingSafeEqual } from "crypto"

// The Notion publish button sends the shared secret in a header; Notion button
// webhooks carry no signature.
export function verifySecret(header: string | string[] | undefined, secret: string | undefined): boolean {
  const given = Array.isArray(header) ? header[0] : header
  if (!given || !secret) return false
  const a = Buffer.from(given)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

const PAGE_ID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i

// The page the button was pressed on. Notion button webhooks send the page
// under `data`; the other shapes are accepted in case that changes.
export function extractPageId(body: unknown): string | null {
  if (!body || typeof body !== "object") return null
  const b = body as any
  for (const candidate of [b.data?.id, b.id, b.page?.id]) {
    if (typeof candidate === "string" && PAGE_ID.test(candidate)) return candidate
  }
  return null
}
