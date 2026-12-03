export type Action = "create" | "update" | "skip-unchanged" | "skip-manual-edit"

// The script's own writes finish within a minute of the translatedAt stamp;
// a later edit means someone touched the English page by hand.
const MANUAL_EDIT_MARGIN_MS = 2 * 60 * 1000

export function decideAction(input: {
  existing?: { sourceHash?: string; translatedAt?: string; lastEditedTime: string }
  hash: string
  force: boolean
}): Action {
  const { existing, hash, force } = input
  if (!existing) return "create"
  if (existing.sourceHash === hash) return "skip-unchanged"
  // The hash is written last; without one the previous write never finished,
  // so the page holds nothing a person needs protected.
  if (!existing.sourceHash) return "update"
  if (!force && existing.translatedAt) {
    const edited = Date.parse(existing.lastEditedTime) - Date.parse(existing.translatedAt)
    if (edited > MANUAL_EDIT_MARGIN_MS) return "skip-manual-edit"
  }
  return "update"
}
