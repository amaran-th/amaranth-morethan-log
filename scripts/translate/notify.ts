import type { ClaudeUsage } from "./claude"

// Every run that spent subscription usage leaves a comment on one "번역 로그"
// issue. The comment mentions the owner, so GitHub mails it to them.

export type PostResult = {
  kind: "created" | "updated" | "failed" | "limit"
  title: string
  koUrl: string
  enUrl?: string
  usage?: ClaudeUsage
  error?: string
  skippedBlocks?: number
  fallbackSegments?: number
}

const OWNER = "amaran-th"
const LABEL = "translation-log"
const n = (x: number) => x.toLocaleString("en-US")
const LABELS: Record<PostResult["kind"], string> = {
  created: "새 번역",
  updated: "재번역",
  failed: "실패",
  limit: "사용량 한도 도달",
}

export function formatComment(results: PostResult[], ctx: { runUrl?: string; remaining?: number }): string | null {
  if (!results.length) return null
  const lines = [`@${OWNER} 번역 실행 결과`, ""]
  for (const r of results) {
    lines.push(`### ${LABELS[r.kind]}: ${r.title}`)
    lines.push(`- 원문: ${r.koUrl}`)
    if (r.enUrl) lines.push(`- 영어: ${r.enUrl}`)
    if (r.usage) {
      lines.push(`- 사용량: 입력 ${n(r.usage.inputTokens)} · 출력 ${n(r.usage.outputTokens)} 토큰 (Claude Code 호출 ${r.usage.calls}회)`)
    }
    if (r.skippedBlocks) lines.push(`- 옮기지 못한 블록: ${r.skippedBlocks}개 (하위 페이지, 동기화 블록 등)`)
    if (r.fallbackSegments) lines.push(`- 서식 없이 옮긴 문단: ${r.fallbackSegments}개 (번역 검증에 실패해 굵게·링크 등 서식을 빼거나 원문을 유지함)`)
    if (r.error) lines.push(`- 오류: ${r.error}`)
    lines.push("")
  }
  if (results.length > 1 || ctx.remaining !== undefined) {
    const total = results.reduce(
      (acc, r) => ({ input: acc.input + (r.usage?.inputTokens ?? 0), output: acc.output + (r.usage?.outputTokens ?? 0) }),
      { input: 0, output: 0 }
    )
    lines.push(`**합계**: ${results.length}편 처리, 입력 ${n(total.input)} · 출력 ${n(total.output)} 토큰`)
    if (ctx.remaining) lines.push(`**남은 글**: ${ctx.remaining}편 (같은 명령을 다시 실행하면 이어서 번역해요)`)
    lines.push("")
  }
  if (ctx.runUrl) lines.push(`실행 로그: ${ctx.runUrl}`)
  return lines.join("\n").trim()
}

export async function postComment(
  body: string,
  opts: { token: string; repo: string; fetchImpl?: typeof fetch }
): Promise<void> {
  const fetchImpl = opts.fetchImpl ?? fetch
  const api = `https://api.github.com/repos/${opts.repo}`
  const headers = {
    Authorization: `Bearer ${opts.token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
  }
  const call = async (url: string, init: RequestInit = {}) => {
    const res = await fetchImpl(url, { ...init, headers })
    if (!res.ok) throw new Error(`GitHub ${init.method ?? "GET"} ${url} → ${res.status}`)
    return res.json()
  }
  const found: any[] = await call(`${api}/issues?labels=${LABEL}&state=all&per_page=1`)
  const number =
    found[0]?.number ??
    (await call(`${api}/issues`, {
      method: "POST",
      body: JSON.stringify({
        title: "번역 로그",
        labels: [LABEL],
        body: "영어 번역 자동 발행이 실행될 때마다 이 이슈에 결과와 사용량을 남겨요.",
      }),
    })).number
  await call(`${api}/issues/${number}/comments`, { method: "POST", body: JSON.stringify({ body }) })
}
