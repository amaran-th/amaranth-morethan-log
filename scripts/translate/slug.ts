const MAX_LENGTH = 80

// URL slug for an English post: lowercase ASCII words joined by hyphens,
// deduplicated with -2, -3, ... against slugs already in the database.
export function englishSlug(title: string, taken: Set<string>): string {
  const words = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  let base = ""
  for (const word of words) {
    const next = base ? `${base}-${word}` : word
    if (next.length > MAX_LENGTH) break
    base = next
  }
  if (!base) base = words[0]?.slice(0, MAX_LENGTH) || "post"
  let slug = base
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`
  return slug
}
