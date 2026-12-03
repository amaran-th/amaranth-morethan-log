import { NextApiRequest, NextApiResponse } from "next"
import { extractPageId, verifySecret } from "src/libs/webhook"

// Called by the Notion "발행하기" button. Translation takes minutes, longer than
// a function may run, so this only hands the page to the GitHub Actions
// workflow (.github/workflows/translate.yml) and returns.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST")
    return res.status(405).json({ error: "method not allowed" })
  }
  if (!verifySecret(req.headers["x-webhook-secret"], process.env.NOTION_WEBHOOK_SECRET)) {
    return res.status(401).json({ error: "invalid secret" })
  }
  const pageId = extractPageId(req.body)
  if (!pageId) {
    console.warn("notion-webhook: no page id in body", JSON.stringify(req.body)?.slice(0, 1000))
    return res.status(400).json({ error: "no page id" })
  }

  const repo = process.env.GITHUB_REPOSITORY || "amaran-th/amaranth-morethan-log"
  const dispatch = await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_DISPATCH_TOKEN}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ event_type: "translate-page", client_payload: { pageId } }),
  }).catch((err: Error) => ({ ok: false, status: 0, text: async () => err.message }))

  if (!dispatch.ok) {
    console.error("notion-webhook: dispatch failed", dispatch.status, await dispatch.text())
    return res.status(502).json({ error: "dispatch failed" })
  }
  return res.status(202).json({ queued: pageId })
}
