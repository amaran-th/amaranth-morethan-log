# 영어 번역본 자동 발행 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Notion의 '발행하기' 버튼 하나로 한국어 글의 영어 번역본이 `/en/<slug>`에 자동 공개되게 한다.

**Architecture:** 번역본은 같은 Notion DB의 영어 페이지(`lang=en`, `sourceId`=원문 id)로 저장한다. 사이트는 `/en/index`, `/en/[slug]`를 추가하고 hreflang으로 원문과 묶는다. 번역은 `scripts/translate`의 CLI가 Notion 공식 API로 원문을 읽고, `claude -p`(구독)로 텍스트만 번역하고, 검증 후 Notion에 쓴다. 버튼 웹훅 → `/api/notion-webhook` → GitHub `repository_dispatch` → Actions에서 CLI 실행.

**Tech Stack:** Next.js 13 Pages Router, TypeScript, `@notionhq/client`, `notion-client`(사이트 읽기), Claude Code CLI(`claude -p`), GitHub Actions, `node:test` + `tsx`

**Spec:** `docs/superpowers/specs/2026-12-03-english-translation-design.md`

## Global Constraints

- 기존 한국어 URL, slug, 댓글 이슈 매핑은 바뀌지 않는다.
- 영어 글은 한국어 목록·사이트맵 한국어 항목·검색 인덱스·잔디·이전/다음 글·시리즈·태그/카테고리 집계에 들어가지 않는다.
- 언어 자동 리다이렉트 금지. Next.js 내장 `i18n` 설정 사용 금지.
- 번역 호출은 `claude -p`만 사용한다. Anthropic SDK/API 키를 쓰지 않는다.
- Notion 속성 이름: `lang`(select: `ko`/`en`), `sourceId`(rich_text), `sourceHash`(rich_text), `translatedAt`(date). `lang`이 비어 있으면 `ko`.
- 영어 slug는 한 번 정해지면 재번역 때도 바꾸지 않는다.
- 해시가 같으면 번역 호출 없이 종료하고 알림도 보내지 않는다.
- 알림: `translation-log` 라벨 이슈에 댓글, 본문에 `@amaran-th` 멘션.
- 환경 변수: `NOTION_TOKEN`, `NOTION_PAGE_ID`(DB id), `NOTION_WEBHOOK_SECRET`, `GITHUB_DISPATCH_TOKEN`, `TOKEN_FOR_REVALIDATE`, `CLAUDE_CODE_OAUTH_TOKEN`(Actions), `GITHUB_TOKEN`, `GITHUB_REPOSITORY`(기본 `amaran-th/amaranth-morethan-log`).
- 사이트 URL: `https://amaran-th.vercel.app`
- 테스트: `node:test` + `node:assert/strict`, 파일은 대상 옆 `*.test.ts`.

## Review Focus

1. **Notion이 호스팅한 이미지 블록**(`image.type === "file"`, 서명된 만료 URL) — 영어 페이지에 URL을 그대로 넣으면 1시간 뒤 깨진다. 내려받아 `fileUploads`로 다시 올려야 한다. (Task 7 테스트)
2. **API로 만들 수 없는 블록**(`child_page`, `child_database`, `link_to_page`, `synced_block`, `unsupported`, `breadcrumb`, `template`) — 전체 실패가 아니라 해당 블록을 건너뛰고 경고를 남겨야 한다. (Task 5 테스트)
3. **`claude -p`가 사용량 한도로 실패** — 실패 알림이 아니라 "한도 도달"로 정상 종료하고, 남은 글 수를 보고해야 한다. (Task 6, 9 테스트)
4. **버튼 웹훅 직후 Notion 반영 지연** — 웹훅 시점에 status가 아직 Public이 아닐 수 있으니 짧게 재시도해야 한다. 영어 페이지에서 버튼을 누른 경우는 아무것도 하지 않아야 한다. (Task 9 테스트)
5. **2000자 넘는 rich text, 100개 넘는 자식 블록** — 번역 결과가 원문보다 길어져 Notion 한도(rich_text 한 조각 2000자)를 넘을 수 있다. 쓰기 전에 조각을 나눠야 한다. (Task 4 테스트)

---

## File Structure

**사이트 (src/)**
- `src/libs/i18n/index.ts` — `Lang`, 사전 `t()`, `postPath()`, `postLang()`, `dateLocale()`
- `src/libs/i18n/translations.ts` — 원문↔번역 짝 찾기
- `src/types/index.ts` — `TPost`에 `lang`, `sourceId`; `PostDetail`에 `lang`, `alternates`, `commentTerm`
- `src/libs/utils/notion/filterPosts.ts` — `lang` 옵션
- `src/components/MetaConfig/index.tsx` — `locale`, `alternates`
- `src/pages/_document.tsx` — `<html lang>`
- `src/pages/[slug].tsx`, `src/pages/en/[slug].tsx`, `src/pages/en/index.tsx`
- `src/libs/post/buildPostProps.ts` — 두 상세 페이지가 공유하는 getStaticProps 본문
- `src/routes/Detail/PostDetail/*` — 문구, 링크, 토글, 영어에서 숨길 요소
- `src/routes/Detail/PostDetail/LanguageToggle.tsx`
- `src/routes/EnglishFeed/index.tsx` — 영어 목록 화면
- `src/pages/sitemap.xml.tsx`, `src/libs/sitemap.ts`
- `src/pages/api/notion-webhook.ts`, `src/libs/webhook.ts`

**번역 CLI (scripts/translate/)**
- `config.ts` — 상수, 환경 변수
- `richText.ts` — rich text ↔ 태그 문자열
- `segments.ts` — 블록 트리에서 번역 조각 추출 / 재조립
- `hash.ts`, `slug.ts`, `plan.ts` — 순수 판단 로직
- `claude.ts` — `claude -p` 실행, 조각 나누기, 검증, 재시도
- `notionSource.ts` — 원문 읽기(블록 트리, 이미지 재업로드), 스키마 보장
- `notionWrite.ts` — 영어 페이지 생성/덮어쓰기
- `notify.ts` — 이슈 댓글
- `revalidate.ts` — 사이트 갱신 호출
- `run.ts` — 한 글 처리 / 여러 글 처리 오케스트레이션
- `index.ts` — CLI 인자 파싱
- `glossary.json`, `prompt.md`
- 재사용: `scripts/migrate-legacy/notion.ts`의 `createThrottle`, `appendBlocks`, `clearChildren`, `uploadFile`, `NotionApi`, `Run`

**기타**
- `.github/workflows/translate.yml`
- `package.json` — `translate`, `translate:test` 스크립트

---

### Task 1: 사이트 언어 모델과 목록 필터

**Files:**
- Create: `src/libs/i18n/index.ts`, `src/libs/i18n/index.test.ts`, `src/libs/i18n/translations.ts`, `src/libs/i18n/translations.test.ts`
- Modify: `src/types/index.ts`, `src/libs/utils/notion/filterPosts.ts`
- Test: `src/libs/utils/notion/filterPosts.test.ts` (새로 만든다)

**Interfaces:**
- Produces:
  - `type Lang = "ko" | "en"`
  - `postLang(post: Pick<TPost, "lang">): Lang` — `post.lang?.[0] === "en" ? "en" : "ko"`
  - `postPath(lang: Lang, slug: string): string` — `ko` → `/${encodeURIComponent(slug)}`, `en` → `/en/${encodeURIComponent(slug)}`
  - `dateLocale(lang: Lang): string` — `ko` → `CONFIG.lang`, `en` → `"en-US"`
  - `t(lang: Lang, key: I18nKey): string`, `I18nKey = "toc" | "prev" | "next" | "adjacentNav" | "readInKorean" | "readInEnglish" | "englishHomeTitle" | "englishHomeDescription" | "koreanHome"`
  - `TPost.lang?: string[]`, `TPost.sourceId?: string`
  - `FilterPostsOptions.lang?: Lang` (기본 `"ko"`)
  - `type TAlternates = { ko: string; en?: string }` (각 언어의 slug)
  - `findAlternates(posts: TPost[], post: TPost): TAlternates | null` — 짝이 되는 상대 글이 Public/PublicOnDetail일 때만 포함. ko 글이면 `{ko: post.slug, en?}`, en 글이면 원문을 찾아 `{ko, en: post.slug}`, 원문이 없으면 `null`
  - `findSource(posts: TPost[], enPost: TPost): TPost | undefined` — `sourceId`(하이픈 유무 무시)로 원문 찾기

- [ ] **Step 1: 실패하는 테스트 작성**

`filterPosts.test.ts`:
```ts
test("filterPosts excludes english posts by default", () => {
  const ko = post({ slug: "a" }), en = post({ slug: "b", lang: ["en"] })
  assert.deepEqual(filterPosts([ko, en]).map((p) => p.slug), ["a"])
})
test("filterPosts lang en returns only english posts", () => {
  assert.deepEqual(filterPosts([ko, en], { lang: "en" }).map((p) => p.slug), ["b"])
})
```
`translations.test.ts`:
```ts
test("korean post with public translation gets both slugs", () => {
  assert.deepEqual(findAlternates([ko, en], ko), { ko: "mockito", en: "mockito-basics" })
})
test("translation matches sourceId with or without hyphens", ...)  // sourceId: "abcd...32hex" vs id "abcd-..."
test("private translation is not an alternate", () => {
  assert.deepEqual(findAlternates([ko, { ...en, status: ["Private"] }], ko), { ko: "mockito" })
})
test("english post without source returns null", () => {
  assert.equal(findAlternates([en], en), null)
})
```
`index.test.ts`:
```ts
test("postPath encodes korean slug and prefixes en", () => {
  assert.equal(postPath("ko", "자바"), "/%EC%9E%90%EB%B0%94")
  assert.equal(postPath("en", "java"), "/en/java")
})
test("every key has ko and en text", () => { for (const k of I18N_KEYS) { assert.ok(t("ko", k)); assert.ok(t("en", k)) } })
```

- [ ] **Step 2: 실패 확인** — Run: `npm test` / Expected: FAIL (모듈 없음)

- [ ] **Step 3: 구현** — 위 Interfaces 그대로. 사전 값: toc 목차/Contents, prev 이전 글/Previous, next 다음 글/Next, adjacentNav 이전 글, 다음 글/Previous and next posts, readInKorean 한국어/한국어, readInEnglish English/English, englishHomeTitle `${CONFIG.blog.title}`/`${CONFIG.blog.title} (English)`, englishHomeDescription 개발 기록/Development notes translated from Korean, koreanHome 한국어 홈/Korean home. `filterPosts`의 기존 필터 체인 끝에 `postLang(post) === lang` 필터 추가.

- [ ] **Step 4: 통과 확인** — Run: `npm test` / Expected: PASS (기존 테스트 포함)

- [ ] **Step 5: 커밋** — `git commit -m "feat: 글 언어 구분과 번역 짝 찾기"`

---

### Task 2: 상세 페이지 다국어화와 `/en/[slug]`

**Files:**
- Create: `src/libs/post/buildPostProps.ts`, `src/pages/en/[slug].tsx`, `src/routes/Detail/PostDetail/LanguageToggle.tsx`
- Modify: `src/pages/[slug].tsx`, `src/types/index.ts`, `src/hooks/usePostQuery.ts`(변경 불필요 시 그대로), `src/routes/Detail/PostDetail/index.tsx`, `PostHeader.tsx`, `PostNavigation.tsx`, `TableOfContents.tsx`, `CommentBox/index.tsx`, `CommentBox/Utterances.tsx`, `site.config.js`, `src/components/MetaConfig/index.tsx`, `src/pages/_document.tsx`

**Interfaces:**
- Consumes: Task 1 전부
- Produces:
  - `PostDetail.lang: Lang`, `PostDetail.alternates: TAlternates | null`, `PostDetail.commentTerm: string`
  - `buildPostProps(lang: Lang, slug: string): Promise<GetStaticPropsResult<any>>` — 기존 `[slug].tsx` getStaticProps 본문을 옮긴 것. `filterPosts(posts, { ...filter, lang })`로 대상 찾기, 이전/다음 글은 `filterPosts(posts, { lang })` 기준, `seriesNav`는 `lang === "ko"`일 때만, `alternates = findAlternates(posts, postDetail)`, `commentTerm`은 ko면 `postDetail.title`, en이면 `findSource(...)?.title ?? postDetail.title`
  - `MetaConfigProps.locale?: "ko_KR" | "en_US"`, `MetaConfigProps.alternates?: { hreflang: string; href: string }[]`
  - `buildAlternateLinks(alternates: TAlternates): { hreflang: string; href: string }[]` — `ko`, `en`(있을 때), `x-default`(=ko). href는 `CONFIG.link + postPath(...)`. `src/libs/i18n/index.ts`에 둔다.

- [ ] **Step 1: 실패하는 테스트 작성** (`src/libs/i18n/index.test.ts`에 추가)
```ts
test("alternate links include x-default pointing to korean", () => {
  assert.deepEqual(buildAlternateLinks({ ko: "자바", en: "java" }), [
    { hreflang: "ko", href: "https://amaran-th.vercel.app/%EC%9E%90%EB%B0%94" },
    { hreflang: "en", href: "https://amaran-th.vercel.app/en/java" },
    { hreflang: "x-default", href: "https://amaran-th.vercel.app/%EC%9E%90%EB%B0%94" },
  ])
})
test("no english alternate means no hreflang links", () => {
  assert.deepEqual(buildAlternateLinks({ ko: "자바" }), [])
})
```
(번역이 없으면 hreflang을 아예 넣지 않는다.)

- [ ] **Step 2: 실패 확인** — `npm test` / FAIL

- [ ] **Step 3: 구현**
  - `buildPostProps` 추출 후 `[slug].tsx`는 `buildPostProps("ko", slug)` 호출로 바꾼다. `getStaticPaths`는 그대로(필터 기본값이 ko).
  - `src/pages/en/[slug].tsx`: `getStaticPaths`는 `filterPosts(posts, { lang: "en" }).slice(0, 20)`을 `/en/<slug>`로, `fallback: "blocking"`. 페이지 컴포넌트는 기존 `DetailPage`와 같되 메타의 `url`, `locale`, JSON-LD `inLanguage`(`en-US`/`ko-KR`)를 `post.lang` 기준으로 만든다. 두 페이지가 같은 컴포넌트를 쓰도록 `DetailPage`를 `src/routes/Detail/DetailPage.tsx`로 옮겨도 된다.
  - `MetaConfig`: `og:locale`을 `props.locale ?? "ko_KR"`로, `alternates`를 `<link rel="alternate" hreflang href>`로 출력.
  - `_document.tsx`: `this.props.__NEXT_DATA__.page.startsWith("/en")`이면 `lang="en"`, 아니면 `CONFIG.lang`.
  - `PostNavigation`: `Props`에 `lang: Lang` 추가, 링크는 `postPath(lang, post.slug)`, 문구는 `t()`, 날짜는 `dateLocale(lang)`.
  - `TableOfContents`: `lang` prop, 제목과 aria-label을 `t(lang, "toc")`.
  - `PostHeader`: 날짜 `dateLocale(data.lang)`, en이면 태그 숨김. 제목 아래에 `<LanguageToggle alternates={data.alternates} current={data.lang} />`.
  - `LanguageToggle`: `alternates?.en`이 있을 때만 `한국어 | English` 두 링크를 렌더링, 현재 언어는 링크가 아닌 강조 텍스트.
  - `PostDetail/index.tsx`: en이면 카테고리, `SeriesCarousel` 숨김.
  - 댓글: `site.config.js`의 `"issue-term": "og:title"` 줄 삭제, `Utterances`는 config 속성을 먼저 적용하고 `issue-term`을 마지막에 설정, `CommentBox`는 `issueTerm={data.commentTerm}`. (기존 한국어 글은 `og:title`과 같은 값인 제목을 넘기므로 매핑이 바뀌지 않는다.)

- [ ] **Step 4: 통과 확인** — `npm test` PASS, `npx tsc --noEmit` 오류 없음, `npm run build` 성공

- [ ] **Step 5: 로컬 확인** — `npm run dev` 후 아무 한국어 글을 열어 댓글이 기존 스레드로 뜨는지, 토글이 보이지 않는지(아직 번역 없음), `<html lang="ko">`인지 확인

- [ ] **Step 6: 커밋** — `git commit -m "feat: 영어 글 상세 페이지와 hreflang, 언어 토글"`

---

### Task 3: 영어 목록 페이지와 사이트맵

**Files:**
- Create: `src/pages/en/index.tsx`, `src/routes/EnglishFeed/index.tsx`, `src/libs/sitemap.ts`, `src/libs/sitemap.test.ts`
- Modify: `src/pages/sitemap.xml.tsx`

**Interfaces:**
- Consumes: `filterPosts`, `findAlternates`, `buildAlternateLinks`, `postPath`, `t`, `dateLocale`
- Produces: `buildPostUrlEntries(posts: TPost[]): string[]` — 공개 목록 글(ko, en) 각각의 `<url>` XML 조각. 짝이 있는 글은 `<xhtml:link rel="alternate" hreflang=... href=.../>`를 포함.

- [ ] **Step 1: 실패하는 테스트 작성**
```ts
test("paired posts list each other as alternates", () => {
  const xml = buildPostUrlEntries([ko, en]).join("")
  assert.match(xml, /<loc>https:\/\/amaran-th\.vercel\.app\/en\/mockito-basics<\/loc>/)
  assert.equal((xml.match(/hreflang="en"/g) ?? []).length, 2)
})
test("unpaired korean post has no alternate links", () => {
  assert.doesNotMatch(buildPostUrlEntries([ko]).join(""), /xhtml:link/)
})
test("english post whose source is private is still listed without alternates", ...)
```

- [ ] **Step 2: 실패 확인** — FAIL

- [ ] **Step 3: 구현**
  - `sitemap.xml.tsx`: 글 항목을 `buildPostUrlEntries(posts)`로 바꾸고, `<urlset>`에 `xmlns:xhtml="http://www.w3.org/1999/xhtml"` 추가, `/en` 홈 항목 추가. 목록 페이지(카테고리/태그/시리즈) 계산은 기존 그대로(ko 글만).
  - `/en/index.tsx`: `getStaticProps`에서 `filterPosts(posts, { lang: "en" })`를 `{slug,title,summary,date}[]`로 넘김, `revalidate: CONFIG.revalidateTime`. `MetaConfig`는 `locale="en_US"`, `url=${CONFIG.link}/en`, 제목/설명은 `t("en", ...)`.
  - `EnglishFeed`: 글 목록(제목 링크, 날짜, 요약)과 상단의 한국어 홈 링크. 기존 피드 스타일 컴포넌트는 재사용하지 않는다(필터·잔디 의존). 페이지네이션 없음.

- [ ] **Step 4: 통과 확인** — `npm test` PASS, `npm run build` 성공

- [ ] **Step 5: 커밋** — `git commit -m "feat: 영어 글 목록과 사이트맵 hreflang"`

---

### Task 4: rich text 태그 변환과 조각 나누기 (번역 CLI)

**Files:**
- Create: `scripts/translate/config.ts`, `scripts/translate/richText.ts`, `scripts/translate/richText.test.ts`
- Modify: `package.json` — `"translate": "tsx --env-file=.env scripts/translate/index.ts"`, `"translate:test": "node --import tsx --test \"scripts/translate/**/*.test.ts\""`

**Interfaces:**
- Produces:
  - `type RichText = any[]` (Notion 공식 API rich text 배열)
  - `toTagged(rt: RichText): { text: string; links: string[] }` — 서식을 태그로: bold `<b>`, italic `<i>`, strikethrough `<s>`, underline `<u>`, code `<code>`, 링크 `<a id=N>`(N은 `links` 인덱스), 수식 mention/inline equation `<eq id=N>`(원문 표현식을 `links`처럼 별도 배열 `equations`에 보관 — 필드 추가 가능). 색상은 버린다. 태그 문자 `<`, `>`, `&`는 원문 텍스트에서 `&lt;` `&gt;` `&amp;`로 이스케이프.
  - `fromTagged(text: string, ctx: { links: string[] }): RichText` — 역변환, 결과 각 조각의 `text.content`가 2000자를 넘으면 같은 서식으로 쪼갠다.
  - `tagSignature(text: string): string` — 태그 이름과 id를 순서 무관하게 정렬해 이은 문자열(검증용).

- [ ] **Step 1: 실패하는 테스트 작성**
```ts
test("round trip keeps bold, code and link", () => {
  const rt = [txt("Use "), txt("Mockito", { bold: true }), txt(" with "), txt("@Mock", { code: true }), txt(" docs", {}, "https://site.mockito.org")]
  const tagged = toTagged(rt)
  assert.equal(tagged.text, "Use <b>Mockito</b> with <code>@Mock</code><a id=0> docs</a>")
  assert.deepEqual(plain(fromTagged(tagged.text, tagged)), plain(rt))
})
test("angle brackets in text are escaped and restored", () => {
  const t = toTagged([txt("List<String> & Map")])
  assert.equal(t.text, "List&lt;String&gt; &amp; Map")
  assert.equal(plain(fromTagged(t.text, t)), "List<String> & Map")
})
test("fromTagged splits content over 2000 chars", () => {
  const out = fromTagged("a".repeat(4500), { links: [] })
  assert.ok(out.every((r) => r.text.content.length <= 2000))
  assert.equal(out.map((r) => r.text.content).join(""), "a".repeat(4500))
})
test("tagSignature ignores order but not counts", () => {
  assert.equal(tagSignature("<b>x</b><a id=0>y</a>"), tagSignature("<a id=0>y</a> <b>x</b>"))
  assert.notEqual(tagSignature("<b>x</b>"), tagSignature("<b>x</b><b>z</b>"))
})
```

- [ ] **Step 2: 실패 확인** — `npm run translate:test` FAIL
- [ ] **Step 3: 구현** — 위 시그니처대로. 파서는 정규식 토크나이저로 충분하다(중첩 허용: `<b><a id=0>x</a></b>`).
- [ ] **Step 4: 통과 확인** — `npm run translate:test` PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat(translate): rich text 서식 태그 변환"`

---

### Task 5: 블록 트리 조각 추출과 재조립

**Files:**
- Create: `scripts/translate/segments.ts`, `scripts/translate/segments.test.ts`

**Interfaces:**
- Consumes: `toTagged`, `fromTagged`
- Produces:
  - `type SourceBlock = { id: string; type: string; [type: string]: any; children?: SourceBlock[] }` — 공식 API 블록 + 재귀 children (Task 7이 채움)
  - `type Segment = { id: string; text: string }` — id는 `"<blockId>:<field>"` (예: `abc:rich_text`, `abc:caption`, `rowId:cell:2`)
  - `extractSegments(blocks: SourceBlock[]): { segments: Segment[]; skipped: { id: string; type: string }[] }`
  - `rebuildBlocks(blocks: SourceBlock[], translations: Map<string, string>): Block[]` — 생성용 블록(`id`·타임스탬프 제거, `children`은 `block[type].children`에 넣음, `appendBlocks` 형식). 조각 맵에 없는 텍스트는 원문 유지.
- 규칙:
  - 번역: `paragraph`, `heading_1~3`, `bulleted_list_item`, `numbered_list_item`, `to_do`, `toggle`, `quote`, `callout`의 `rich_text`; `table_row`의 각 셀; `image`/`video`/`file`/`pdf`/`bookmark`/`embed`의 `caption`
  - 그대로 복사: `code`(caption만 번역), `equation`, `divider`, `table_of_contents`, `bookmark`/`embed`/`video` URL, `column_list`/`column`(자식 재귀)
  - 건너뜀 + `skipped`에 기록: `child_page`, `child_database`, `link_to_page`, `synced_block`, `breadcrumb`, `template`, `unsupported`
  - `callout` 아이콘: emoji만 유지, 그 외는 제거
  - 이미지 블록 자체는 Task 7이 `image.type === "file"`을 `file_upload`로 바꾼 상태로 들어온다고 가정(`rebuildBlocks`는 type별 페이로드를 그대로 복사)
  - 빈 텍스트 조각은 만들지 않는다

- [ ] **Step 1: 실패하는 테스트 작성**
```ts
test("extracts paragraph, nested list and table cells", () => {
  const { segments } = extractSegments([para("p1", "안녕"), bullet("l1", "항목", [para("p2", "자식")]), table("t1", [["가", "나"]])])
  assert.deepEqual(segments.map((s) => s.id), ["p1:rich_text", "l1:rich_text", "p2:rich_text", "r0:cell:0", "r0:cell:1"])
})
test("code block content is not translated but caption is", ...)
test("child_page is skipped and reported", () => {
  const { segments, skipped } = extractSegments([{ id: "c1", type: "child_page", child_page: { title: "x" } }])
  assert.deepEqual(segments, []); assert.deepEqual(skipped, [{ id: "c1", type: "child_page" }])
})
test("rebuild replaces text, strips ids and keeps nesting", () => {
  const blocks = [bullet("l1", "항목", [para("p2", "자식")])]
  const out = rebuildBlocks(blocks, new Map([["l1:rich_text", "Item"], ["p2:rich_text", "Child"]]))
  assert.equal(out[0].id, undefined)
  assert.equal(out[0].bulleted_list_item.rich_text[0].text.content, "Item")
  assert.equal(out[0].bulleted_list_item.children[0].paragraph.rich_text[0].text.content, "Child")
})
test("rebuild drops skipped block types", ...)
test("callout with custom file icon keeps no icon", ...)
```
- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat(translate): 블록 조각 추출과 재조립"`

---

### Task 6: 해시, 영어 slug, 처리 판단, `claude -p` 호출

**Files:**
- Create: `scripts/translate/hash.ts`, `slug.ts`, `plan.ts`, `claude.ts`, `prompt.md`, `glossary.json` 와 각 `*.test.ts`

**Interfaces:**
- Consumes: `SourceBlock`, `Segment`, `tagSignature`
- Produces:
  - `sourceHash(input: { title: string; summary: string; blocks: SourceBlock[] }): string` — sha256 hex. 블록은 `id`, `created_time`, `last_edited_time`, `created_by`, `last_edited_by`, 이미지/파일의 서명 URL(`file.url`, `expiry_time`)을 빼고 키 정렬 JSON으로 직렬화. 이미지는 블록 `id`를 대신 넣는다(이미지 교체 = 새 블록 id).
  - `englishSlug(title: string, taken: Set<string>): string` — 소문자, ASCII 영숫자와 하이픈만, 연속 하이픈 축약, 앞뒤 하이픈 제거, 최대 80자(단어 경계에서 자름), 비면 `"post"`, 중복이면 `-2`, `-3`.
  - `type Action = "create" | "update" | "skip-unchanged" | "skip-manual-edit"`
  - `decideAction(input: { existing?: { sourceHash: string; translatedAt?: string; lastEditedTime: string }; hash: string; force: boolean }): Action` — 기존 없음 → create; 해시 같음 → skip-unchanged(force여도 동일); `lastEditedTime - translatedAt > 2분`이고 `!force` → skip-manual-edit; 나머지 update
  - `class UsageLimitError extends Error`
  - `type ClaudeUsage = { inputTokens: number; outputTokens: number; calls: number }` (input은 `input_tokens + cache_creation_input_tokens + cache_read_input_tokens`)
  - `type ClaudeExec = (args: string[], stdin: string) => Promise<{ stdout: string; code: number }>` — 기본 구현은 `child_process.spawn("claude", args)`
  - `translateSegments(segments: Segment[], opts: { exec?: ClaudeExec; maxChars?: number; retries?: number }): Promise<{ translations: Map<string, string>; usage: ClaudeUsage }>`
    - 조각을 `maxChars`(기본 8000자) 이하 묶음으로 나눠 순서대로 호출
    - 인자: `["-p", <prompt.md 내용 + glossary 직렬화>, "--output-format", "json", "--json-schema", <{items:[{id,text}]}>, "--model", "opus", "--tools", ""]`, stdin은 묶음 JSON
    - 결과 JSON의 `structured_output.items` 사용. `is_error`가 참이거나 `result`/`stdout`에 `/usage limit|rate limit|limit reached/i`가 있으면 `UsageLimitError`
    - 검증: 응답 id 집합 == 요청 id 집합, 각 조각 `tagSignature` 일치. 실패 시 그 묶음만 `retries`(기본 2)회 재시도, 그래도 실패하면 `Error("translation validation failed: <ids>")`
    - usage는 모든 호출의 `usage` 합산
  - `prompt.md` 내용(정확한 문구는 구현자): 자연스러운 기술 블로그 영어, 태그 유지, 코드 식별자·에러 메시지·명령어 미번역, 용어집 준수, 한국 특유 맥락은 짧은 설명 추가, 입력 id 전부 반환. 제목·요약도 `__title`, `__summary` id 조각으로 같은 호출에 넣는다.
  - `glossary.json`: `{ "우테코": "Woowa Tech Course", "우아한테크코스": "Woowa Tech Course", "회고": "Retrospective", "기술부채": "Tech Debt" }`

- [ ] **Step 1: 실패하는 테스트 작성**
```ts
// hash.test.ts
test("hash ignores signed image urls and timestamps", () => {
  assert.equal(sourceHash(withImageUrl("https://s3/...?X-Amz=1")), sourceHash(withImageUrl("https://s3/...?X-Amz=2")))
})
test("hash changes when text changes", ...)
// slug.test.ts
test("english slug", () => {
  assert.equal(englishSlug("How to Use Mockito: Basics!", new Set()), "how-to-use-mockito-basics")
  assert.equal(englishSlug("How to Use Mockito: Basics!", new Set(["how-to-use-mockito-basics"])), "how-to-use-mockito-basics-2")
  assert.equal(englishSlug("자바", new Set()), "post")
})
// plan.test.ts
test("decideAction", () => {
  assert.equal(decideAction({ hash: "h" , force: false }), "create")
  assert.equal(decideAction({ existing: ex("h", "10:00", "10:01"), hash: "h", force: true }), "skip-unchanged")
  assert.equal(decideAction({ existing: ex("old", "10:00", "10:01"), hash: "h", force: false }), "update")
  assert.equal(decideAction({ existing: ex("old", "10:00", "10:30"), hash: "h", force: false }), "skip-manual-edit")
  assert.equal(decideAction({ existing: ex("old", "10:00", "10:30"), hash: "h", force: true }), "update")
})
// claude.test.ts (fake exec)
test("splits into batches and sums usage", ...)          // maxChars 작게, exec 호출 2회, usage 합산
test("retries a batch whose tags changed then succeeds", ...)
test("throws after retries when ids are missing", ...)
test("usage limit output raises UsageLimitError", async () => {
  const exec = async () => ({ code: 1, stdout: JSON.stringify({ is_error: true, result: "Claude AI usage limit reached" }) })
  await assert.rejects(translateSegments([seg], { exec }), UsageLimitError)
})
```
- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 실제 호출 점검** — `npx tsx -e` 등으로 `translateSegments([{id:"1",text:"<b>안녕</b>하세요"}])`를 한 번 실행해 `<b>` 유지와 usage가 0이 아닌지 확인
- [ ] **Step 6: 커밋** — `git commit -m "feat(translate): 해시, slug, 처리 판단, claude 호출"`

---

### Task 7: Notion 읽기·쓰기

**Files:**
- Create: `scripts/translate/notionSource.ts`, `notionWrite.ts`, 각 `*.test.ts`
- Reuse: `scripts/migrate-legacy/notion.ts` (`createThrottle`, `appendBlocks`, `clearChildren`, `uploadFile`, `NotionApi`, `Run`)

**Interfaces:**
- Consumes: `SourceBlock`, `rebuildBlocks`, `englishSlug`
- Produces:
  - `type DbPost = { id: string; title: string; summary: string; slug: string; status?: string; lang: "ko" | "en"; sourceId?: string; sourceHash?: string; translatedAt?: string; lastEditedTime: string; date?: string; type?: string; category?: string; tags: string[]; series?: string; thumbnail?: any; author?: string[] }`
  - `ensureSchema(api, run, dbId): Promise<void>` — 없으면 `lang`(select, 옵션 ko/en), `sourceId`, `sourceHash`(rich_text), `translatedAt`(date) 추가
  - `listDbPosts(api, run, dbId): Promise<DbPost[]>`
  - `getDbPost(api, run, pageId): Promise<DbPost>`
  - `fetchBlockTree(api, run, pageId, opts?: { fetchFile?: (url: string) => Promise<LoadedFile> }): Promise<SourceBlock[]>` — `has_children`면 재귀. `image`/`file`/`pdf`/`video` 중 `type === "file"`(Notion 호스팅)은 내려받아 `uploadFile`로 올리고 `{ type: "file_upload", file_upload: { id } }`로 바꾼다. 재업로드는 해시 계산 뒤가 아니라 **쓰기 직전**에만 필요하므로 `opts.fetchFile`이 없으면 바꾸지 않는다(해시 계산용 읽기에서 업로드 비용 방지).
  - `createEnglishPage(api, run, dbId, input: { source: DbPost; title: string; summary: string; slug: string; hash: string; blocks: Block[] }): Promise<string>` — 속성: title, summary, slug, lang=en, sourceId=source.id, sourceHash, status=Public, date/type/category/tags/series/thumbnail/author 원문 복사. 블록 추가 후 마지막에 `translatedAt=now` 업데이트. 반환 페이지 id.
  - `overwriteEnglishPage(api, run, pageId, input: { title; summary; hash; blocks: Block[]; source: DbPost }): Promise<void>` — `clearChildren` → `appendBlocks` → 속성(title, summary, sourceHash, date/tags 등 원문 복사, slug는 그대로) → 마지막에 `translatedAt=now`

- [ ] **Step 1: 실패하는 테스트 작성** (fake api, `scripts/migrate-legacy/notion.test.ts`의 `fakeApi` 방식)
```ts
test("fetchBlockTree recurses into children", ...)
test("hosted image is re-uploaded when fetchFile is given", async () => {
  // image.type "file" → uploadFile 호출 → 결과 블록 image.type === "file_upload"
})
test("external image keeps its url", ...)
test("createEnglishPage sets lang en, sourceId and status Public, and writes translatedAt last", ...)  // pages.update 호출이 append 이후인지 확인
test("overwriteEnglishPage keeps slug", ...)  // update 페이로드에 slug 없음
test("ensureSchema adds only missing properties", ...)
```
- [ ] **Step 2: 실패 확인** — FAIL
- [ ] **Step 3: 구현** — 속성 이름은 기존 DB와 같다(`title`, `summary`, `slug`, `status`, `date`, `type`, `category`, `tags`, `series`, `thumbnail`, `author`). 원문 속성 읽기는 `listDatabasePages`의 방식(`page.properties.<name>`)을 따른다.
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `git commit -m "feat(translate): 노션 원문 읽기와 영어 페이지 쓰기"`

---

### Task 8: 알림과 사이트 갱신

**Files:**
- Create: `scripts/translate/notify.ts`, `scripts/translate/revalidate.ts`, 각 `*.test.ts`

**Interfaces:**
- Produces:
  - `type PostResult = { kind: "created" | "updated" | "failed" | "limit"; title: string; koUrl: string; enUrl?: string; usage?: ClaudeUsage; error?: string; skippedBlocks?: number }`
  - `formatComment(results: PostResult[], ctx: { runUrl?: string; remaining?: number }): string | null` — 번역 호출이 있었던 결과(`created`/`updated`/`failed`/`limit`)가 없으면 `null`. 첫 줄 `@amaran-th`, 글별 항목(결과, 원문·영어 링크, 입력/출력 토큰, 호출 수, 건너뛴 블록 수, 오류), 여러 글이면 합계와 `remaining`, 마지막 줄 실행 링크.
  - `postComment(body: string, opts: { token: string; repo: string; fetchImpl?: typeof fetch }): Promise<void>` — `GET /repos/{repo}/issues?labels=translation-log&state=all&per_page=1` → 없으면 `POST /repos/{repo}/issues` (`title: "번역 로그"`, `labels: ["translation-log"]`) → `POST /repos/{repo}/issues/{n}/comments`
  - `revalidatePaths(paths: string[], opts: { site: string; secret: string; fetchImpl?: typeof fetch }): Promise<void>` — 경로마다 `GET {site}/api/revalidate?secret=..&path=<encodeURIComponent(path)>`; 실패는 경고만

- [ ] **Step 1: 실패하는 테스트 작성**
```ts
test("no translation call means no comment", () => assert.equal(formatComment([], {}), null))
test("comment mentions owner and shows tokens", () => {
  const body = formatComment([{ kind: "created", title: "Mockito", koUrl: "k", enUrl: "e", usage: { inputTokens: 12340, outputTokens: 9870, calls: 3 } }], { runUrl: "r" })!
  assert.match(body, /^@amaran-th/); assert.match(body, /12,340/); assert.match(body, /9,870/)
})
test("limit result reports remaining posts", ...)
test("postComment creates the log issue once then comments", ...)  // fake fetch: 빈 목록 → 생성 → 댓글
test("postComment reuses existing log issue", ...)
```
- [ ] **Step 2~4: 실패 확인 → 구현 → 통과 확인**
- [ ] **Step 5: 커밋** — `git commit -m "feat(translate): 실행 알림 댓글과 사이트 갱신"`

---

### Task 9: 오케스트레이션과 CLI

**Files:**
- Create: `scripts/translate/run.ts`, `scripts/translate/run.test.ts`, `scripts/translate/index.ts`

**Interfaces:**
- Consumes: Task 5~8 전부
- Produces:
  - `type Deps = { api; run; dbId; translate: typeof translateSegments; fetchFile; revalidate: (paths: string[]) => Promise<void>; now: () => Date; sleep: (ms: number) => Promise<void>; log: (msg: string) => void }`
  - `translatePost(deps: Deps, sourceId: string, opts: { force: boolean; waitForPublic: boolean }): Promise<PostResult | { kind: "skipped"; reason: string }>`
    1. `getDbPost`. `waitForPublic`이면 status가 Public이 아니거나 slug가 비어 있을 때 10초 간격 최대 6회 다시 읽는다. 끝내 아니면 skipped.
    2. 원문 lang이 en이면 skipped(`"english page"`).
    3. 같은 `sourceId`의 영어 페이지 찾기(`listDbPosts`), `fetchBlockTree`(업로드 없음)로 해시 → `decideAction`. skip 계열이면 반환.
    4. `extractSegments` + `__title`/`__summary` 조각 → `translate` → `fetchBlockTree(..., { fetchFile })`로 이미지 재업로드된 트리를 다시 받아 `rebuildBlocks` (번역 맵은 블록 id 기준이라 그대로 적용)
    5. create면 `englishSlug(title, 기존 slug 전체)`로 `createEnglishPage`, update면 `overwriteEnglishPage`
    6. `revalidate([postPath("en", enSlug), postPath("ko", source.slug), "/en", "/"])`
    7. `UsageLimitError`는 `{ kind: "limit" }`로, 그 외 오류는 `{ kind: "failed", error }`로 반환(Notion 쓰기 전에 실패하면 아무것도 쓰지 않음)
  - `translateAll(deps, opts: { force: boolean; limit?: number; concurrency: number }): Promise<{ results: PostResult[]; remaining: number }>` — 대상: Public이고 lang ko이며 (영어 없음 또는 해시 다름)인 Post 타입 글, 최신 글부터. 동시에 `concurrency`개(기본 3). 한 글이라도 `limit`이 나오면 새 글 시작을 멈추고 진행 중인 글은 마저 끝낸 뒤 반환. `remaining`은 처리하지 못한 대상 수.
  - CLI(`index.ts`): `--page <id>` | `--all`, `--apply`(없으면 dry-run: 대상과 예정 action만 출력, 번역·쓰기·알림 없음), `--force`, `--limit N`, `--concurrency N`. 시작 시 `ensureSchema`. 끝나면 `formatComment` → 있으면 `postComment`. `GITHUB_TOKEN` 없으면 `gh auth token` 결과 사용, 그것도 없으면 경고 후 생략. 종료 코드: failed가 있으면 1, limit만 있으면 0.

- [ ] **Step 1: 실패하는 테스트 작성** (전부 fake deps)
```ts
test("unchanged source makes no translate call", ...)            // translate 호출 0, 결과 skipped
test("english page id given is skipped", ...)
test("waits until status becomes Public", ...)                    // 첫 2회 Private, 3회째 Public → sleep 2회
test("create path writes page and revalidates four paths", ...)
test("usage limit returns limit and writes nothing", ...)
test("translateAll stops starting new posts after a limit", async () => {
  // 대상 5편, concurrency 1, 2번째에서 UsageLimitError → results 2개(created, limit), remaining 3
})
```
- [ ] **Step 2~4: 실패 확인 → 구현 → 통과 확인** — `npm run translate:test`
- [ ] **Step 5: 시범 실행** — `npm run translate -- --page <짧은 글 id>`(dry-run) → `--apply`. 사용자가 고른 글 1~2편으로 실행하고 `npm run dev`에서 `/en/<slug>` 렌더링, 원문 토글, hreflang, 댓글 공유, 번역 로그 이슈 댓글과 메일 수신을 확인. 깨지는 블록이 있으면 Task 5로 돌아가 고친다.
- [ ] **Step 6: 커밋** — `git commit -m "feat(translate): 번역 실행과 CLI"`

---

### Task 10: 웹훅 API

**Files:**
- Create: `src/libs/webhook.ts`, `src/libs/webhook.test.ts`, `src/pages/api/notion-webhook.ts`

**Interfaces:**
- Produces:
  - `verifySecret(header: string | string[] | undefined, secret: string | undefined): boolean` — 둘 다 문자열이고 길이가 같을 때 `crypto.timingSafeEqual`
  - `extractPageId(body: unknown): string | null` — `body.data.id` → `body.id` → `body.page.id` 순으로 찾고, 32자리 hex(하이픈 허용)만 인정
  - API: `POST`만, 비밀값 불일치 401, id 없음 400(본문 앞부분을 `console.warn`으로 남겨 실제 구조 확인), 성공 시 `POST https://api.github.com/repos/${GITHUB_REPOSITORY}/dispatches` (`event_type: "translate-page"`, `client_payload: { pageId }`, `Authorization: Bearer ${GITHUB_DISPATCH_TOKEN}`) 후 202. 디스패치 실패 502.

- [ ] **Step 1: 실패하는 테스트 작성**
```ts
test("verifySecret", () => {
  assert.equal(verifySecret("abc", "abc"), true)
  assert.equal(verifySecret("abd", "abc"), false)
  assert.equal(verifySecret(undefined, "abc"), false)
  assert.equal(verifySecret("abc", undefined), false)
})
test("extractPageId finds data.id", () => {
  assert.equal(extractPageId({ data: { id: "2b1c0a7e-1f0b-4c8e-9d2a-0123456789ab" } }), "2b1c0a7e-1f0b-4c8e-9d2a-0123456789ab")
})
test("extractPageId rejects non-id values", () => assert.equal(extractPageId({ data: { id: "../x" } }), null))
```
- [ ] **Step 2~4: 실패 확인 → 구현 → 통과 확인** — `npm test`
- [ ] **Step 5: 커밋** — `git commit -m "feat: 노션 발행 버튼 웹훅 API"`

---

### Task 11: GitHub Actions와 연결 확인

**Files:**
- Create: `.github/workflows/translate.yml`

- [ ] **Step 1: 워크플로 작성**
  - `on`: `repository_dispatch: { types: [translate-page] }`, `workflow_dispatch: { inputs: { pageId: { required: true } } }`
  - `permissions: { contents: read, issues: write }`
  - `concurrency: { group: "translate-${{ github.event.client_payload.pageId || inputs.pageId }}", cancel-in-progress: false }`
  - steps: checkout → `actions/setup-node@v4`(node 20, npm 캐시) → `npm ci` → `npm i -g @anthropic-ai/claude-code` → `npm run translate -- --page "$PAGE_ID" --apply`
  - env: `NOTION_TOKEN`, `NOTION_PAGE_ID`, `TOKEN_FOR_REVALIDATE`, `CLAUDE_CODE_OAUTH_TOKEN`(secrets), `GITHUB_TOKEN: ${{ github.token }}`, `RUN_URL: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}`
  - `translate` npm 스크립트의 `--env-file=.env`는 Actions에 `.env`가 없으므로, `index.ts`에서 파일이 있을 때만 읽도록 하거나 Actions에서는 `npx tsx scripts/translate/index.ts`를 직접 호출한다.
  - CLI는 `RUN_URL`을 알림 댓글의 실행 링크로 쓴다(Task 9 `formatComment`의 `runUrl`).
- [ ] **Step 2: 커밋·푸시** — `git commit -m "ci: 번역 워크플로"` (푸시는 사용자 확인 후)
- [ ] **Step 3: 사용자 설정 안내** — GitHub secrets(`NOTION_TOKEN`, `NOTION_PAGE_ID`, `TOKEN_FOR_REVALIDATE`, `CLAUDE_CODE_OAUTH_TOKEN`), Vercel 환경 변수(`GITHUB_DISPATCH_TOKEN`: 이 저장소 Contents read/write fine-grained PAT, `GITHUB_REPOSITORY`)
- [ ] **Step 4: 끝까지 확인** — Actions 화면에서 `workflow_dispatch`로 한 글 실행 → 성공. 이어서 사용자가 실제 글에서 발행하기 버튼 → Vercel 로그에서 웹훅 수신, Actions 실행, `/en/<slug>` 공개, 알림 메일 확인. 해시가 같은 글에서 버튼을 다시 눌러 알림이 오지 않는지 확인.

---

### Task 12: 기존 글 일괄 번역

- [ ] **Step 1:** `npm run translate -- --all` (dry-run)으로 대상 수 확인
- [ ] **Step 2:** `npm run translate -- --all --apply --concurrency 3` 실행. 한도에 걸리면 출력된 남은 글 수를 사용자에게 알리고, 한도가 풀린 뒤 같은 명령을 다시 실행
- [ ] **Step 3:** 결과의 failed 글과 skipped 블록 목록을 사용자에게 보고하고, 무작위 5편을 열어 렌더링 확인
- [ ] **Step 4:** Search Console에 사이트맵 다시 제출 안내
