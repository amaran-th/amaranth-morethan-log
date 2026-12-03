# 영어 번역본 자동 발행 설계

- 작성일: 2026-12-03
- 대상: amaran-th.vercel.app (morethan-log, Notion)

## 1. 목표

해외 검색 노출을 늘린다. 한국어 글마다 영어 번역본을 별도 URL(`/en/<slug>`)로 제공하고, 검색엔진이 두 페이지를 같은 글의 언어별 버전으로 인식하게 한다.

사용자가 할 일은 지금처럼 **Notion에서 '발행하기' 버튼을 누르는 것뿐**이다. 번역, 영어 페이지 생성, 공개, 사이트 반영은 모두 자동으로 처리한다. 번역에 드는 모델 사용량은 **사용자의 Claude 구독 계정**(Claude Code)에서 차감한다. Claude API 크레딧은 쓰지 않는다.

**성공 기준**
- 발행하기 버튼을 누르면 몇 분 안에 `/en/<english-slug>`가 공개되고, 한국어 원문에 언어 토글과 hreflang이 생긴다.
- 기존 한국어 URL, 색인, 댓글은 하나도 바뀌지 않는다.
- 글을 고친 뒤 발행하기 버튼을 다시 누르면 영어본이 갱신된다. 본문이 그대로면 아무것도 하지 않는다.
- 기존 글 약 230편은 출시 때 로컬에서 한 번에 일괄 번역한다. 사용량 한도로 중간에 멈추면 다시 실행해서 남은 글부터 이어 간다.

**범위 밖**
- 영어 태그·카테고리·시리즈 목록 페이지
- 영어 검색 페이지
- 한국어 본문의 영어 키워드 보강(별도 작업)
- 커스텀 도메인

**하지 말 것(anti-goals)**
- 한 URL에서 언어별로 다른 내용을 보여주기(쿠키, Accept-Language)
- 언어 자동 리다이렉트. Googlebot은 언어 정보 없이 크롤링하므로 한쪽 버전이 색인에서 빠진다.
- 영어 글이 한국어 목록, 사이트맵, 검색 인덱스, 잔디, 이전/다음 글에 섞여 들어가는 것

## 2. 접근 방식

### 번역본 저장 위치
| 방식 | 장단점 | 결정 |
|---|---|---|
| **같은 Notion DB에 영어 페이지로 저장** | 렌더러, 이미지, ISR을 그대로 재사용. Notion에서 직접 수정 가능. Notion을 읽는 횟수도 그대로 | **채택** |
| 렌더링 시점 실시간 번역 + 캐시 | 원문 수정이 자동 반영되지만 검수 불가, KV 저장소 필요, 크롤러 첫 요청이 느림 | 기각 |
| 저장소에 마크다운 파일 | git 이력이 남지만 렌더러가 두 개가 되어 화면이 달라짐 | 기각 |
| 영어 전용 Notion DB | DB가 깔끔하지만 Notion 요청 2배, 설정·태그 이중 관리 | 기각 |

### 번역 실행 주체
| 방식 | 장단점 | 결정 |
|---|---|---|
| **스크립트 + `claude -p`(Claude Code 헤드리스)** | 구독 사용량 사용. Notion 읽기·쓰기와 검증은 코드가 맡아 결과가 일정함 | **채택** |
| 스크립트 + Claude API | 가장 안정적이지만 별도 API 크레딧 필요 | 사용자가 구독 사용을 원해 기각 |
| Claude Code 에이전트에 작업 전체 위임 | 코드가 적지만 실행마다 결과가 달라지고 실패 감지가 어려움 | 기각 |

### 트리거
| 방식 | 결정 |
|---|---|
| **발행하기 버튼의 웹훅** → Vercel API → GitHub Actions | 발행 시 즉시 번역. **채택** |
| Notion 통합(integration) 웹훅 | 속성 변경마다 이벤트가 와서 걸러야 함. 기각 |
| 웹훅 없이 cron만 | 단순하지만 최대 수십 분 지연. 사용자가 수정 때도 발행하기 버튼을 누르므로 cron은 두지 않는다. 기각 |

## 3. 전체 흐름

```
[발행하기 버튼]  status=Public, date, slug 설정 + 웹훅 전송
      │  POST https://amaran-th.vercel.app/api/notion-webhook
      │  header X-Webhook-Secret
      ▼
[Vercel] /api/notion-webhook
      │  비밀값 확인 → 페이지 id 추출 → GitHub repository_dispatch → 202
      ▼
[GitHub Actions] translate.yml (event: translate-page)
      │  npm run translate -- --page <id> --apply
      │    1. Notion에서 원문 읽기 (status가 Public이 될 때까지 짧게 재시도)
      │       영어본이 있고 sourceHash가 같으면 여기서 종료 (사용량 소모 없음)
      │    2. 번역할 텍스트 추출
      │    3. claude -p --json-schema ... 로 번역 (구독 사용량)
      │    4. 검증 → 실패 시 재시도
      │    5. 영어 페이지 생성 또는 같은 페이지 덮어쓰기, status=Public
      │    6. /api/revalidate 호출: /en/<slug>, /<원문 slug>, /en, /
      ▼
[사이트] 영어 글 공개, 원문에 언어 토글·hreflang 표시

[로컬, 출시 때 한 번] 기존 글 일괄 번역
      npm run translate -- --all --apply
        - 번역이 없거나 원문이 바뀐 Public 글을 모두 처리
        - 사용자의 로그인된 Claude Code 사용
        - 중간에 멈춰도 다시 실행하면 남은 글부터 이어 감
```

## 4. Notion DB 스키마

기존 DB에 속성을 추가한다. 기존 한국어 글은 `lang`이 비어 있으면 `ko`로 본다.

| 속성 | 타입 | 내용 |
|---|---|---|
| `lang` | select | `ko` / `en` |
| `sourceId` | text | 영어 페이지 → 한국어 원문의 페이지 id. relation은 사이트가 쓰는 비공식 Notion 클라이언트(`getPageProperties`)에서 값을 읽을 수 없어 text로 둔다 |
| `sourceHash` | text | 번역 당시 원문(제목, 요약, 본문)의 해시 |
| `translatedAt` | date | 번역 시각. 이후 영어 페이지를 사람이 편집했는지 판단할 때 사용 |

영어 페이지의 나머지 속성:
- `title`, `summary`: 번역
- `slug`: 영어 제목을 바탕으로 만든 ASCII kebab-case. 중복되면 `-2`를 붙인다. **한 번 정하면 재번역 때도 바꾸지 않는다.**
- `date`, `type`, `category`, `tags`, `series`, `thumbnail`: 원문 값을 복사
- `status`: Public

Notion 뷰: "한국어"(`lang ≠ en`), "English"(`lang = en`) 뷰를 추가한다. 사이트는 모든 뷰의 글을 합쳐 읽으므로(`getAllPageIds.ts`) **필터 없는 뷰를 하나 남겨 두어야 한다.** 구현 시 뷰 필터에 영향을 받지 않게 할 수 있으면 그렇게 한다.

## 5. 번역 스크립트 (`scripts/translate/`)

`npm run translate` 하나로 웹훅 실행과 로컬 일괄 번역을 모두 처리한다. 기존 `scripts/migrate-legacy`의 Notion 클라이언트와 블록 처리 코드를 재사용한다.

### 옵션
| 옵션 | 동작 |
|---|---|
| (없음) | dry-run: 번역 대상 목록만 출력 |
| `--apply` | 실제로 번역하고 Notion에 쓴다 |
| `--page <id>` | 특정 원문 하나만 처리 |
| `--all` | 번역이 없거나 `sourceHash`가 달라진 Public 원문을 모두 처리 (최신 글부터) |
| `--limit <N>` | 처리할 글 수 상한 (시범 실행용) |
| `--concurrency <N>` | 동시에 번역할 글 수. 일괄 번역 시간을 줄이기 위함. 기본값은 구현자가 정한다 |
| `--force` | 영어 페이지가 수동 편집됐어도 덮어씀 |

### 번역 대상 추출
- 번역함: 문단, 제목, 목록, 할 일, 토글, 인용, callout, 표 셀, 이미지 캡션
- 그대로 복사: 코드 블록, 수식, 이미지, 파일, 임베드, 북마크, 구분선, 목차
- rich text 서식(굵게, 기울임, 인라인 코드, 링크)은 `<b>…</b>`, `<code>…</code>`, `<a id=N>…</a>` 같은 태그로 바꿔 보내고, 응답에서 원래 서식으로 복원한다.

### 번역 호출
- `claude -p`에 지시문과 `[{id, text}]` JSON을 stdin으로 넘긴다. `--output-format json`, `--json-schema`로 `[{id, text}]` 형식을 강제한다.
- 도구 사용은 막는다. 번역만 하고 파일이나 Notion에 접근하지 않는다.
- 긴 글은 블록 단위로 나눠 여러 번 호출한다. 기준은 구현자가 정한다(대략 한 호출에 1만 자 이내).
- 지시문에 포함할 것
  - 기술 블로그 톤의 자연스러운 영어
  - 코드 식별자, 에러 메시지, 명령어는 번역하지 않음
  - 태그 표시를 그대로 유지
  - 용어집(`scripts/translate/glossary.json`). 예: 우테코 → Woowa Tech Course
  - 한국 특유의 맥락은 짧은 설명을 덧붙임

### 검증
- 응답 id 집합이 요청과 같아야 한다.
- 서식 태그 개수와 짝이 원문과 같아야 한다.
- 실패하면 같은 조각을 2회까지 재시도한다. 그래도 실패하면 그 글은 쓰지 않고 실패로 기록한다.

### 쓰기
- 새 번역: 영어 페이지를 만들고 블록을 추가한다.
- 재번역: **같은 영어 페이지**의 본문 블록을 모두 지우고 다시 추가한다. 페이지 id와 slug는 유지한다.
- 수동 편집 보호: 영어 페이지의 최종 편집 시각이 `translatedAt`보다 늦으면, `--force` 없이는 덮어쓰지 않고 로그에 "수동 확인 필요"를 남긴다. 스크립트 자신의 쓰기로 편집 시각이 바뀌는 문제는 `translatedAt`을 쓰기 완료 후에 기록해서 피한다(허용 오차는 구현자가 정한다).
- 쓰기가 끝나면 `/api/revalidate`를 호출한다.

### 사용량 한도
구독의 사용량 한도에 걸리면 새 글 번역을 멈추고, 진행 중이던 글은 쓰지 않은 채 정상 종료한다. 끝에 "완료 N편, 남은 글 M편"을 출력한다. 다시 실행하면 완료된 글은 해시가 같아 건너뛰므로 자연스럽게 이어진다.

### 실행 알림
번역 호출이 한 번이라도 일어난 실행과 실패한 실행은 메일로 알린다. 해시가 같아 건너뛴 실행은 알리지 않는다.
- 방식: 저장소에 `translation-log` 라벨이 붙은 "번역 로그" 이슈를 하나 두고, 실행마다 댓글을 단다. 댓글은 Actions의 `GITHUB_TOKEN`(github-actions 봇)으로 작성하고 저장소 주인(`amaran-th`)을 멘션해서 GitHub 알림 메일이 확실히 가게 한다. 이슈가 없으면 첫 실행 때 만든다. utterances 댓글 이슈와는 라벨과 제목으로 구분된다.
- 댓글 내용: 결과(새 번역 / 재번역 / 실패 / 한도 도달), 원문 제목과 링크, 영어 링크, `claude -p` 결과에서 합산한 입력·출력 토큰 수와 호출 횟수, Actions 실행 링크, 실패 시 오류 요약
- 로컬 일괄 번역은 실행이 끝날 때 요약 댓글 하나를 단다(완료·실패·남은 글 수, 총 토큰). 로컬에서는 `gh` CLI 또는 `GITHUB_TOKEN` 환경 변수로 작성한다.

## 6. Vercel 웹훅 API (`src/pages/api/notion-webhook.ts`)

- `POST`만 받는다.
- `X-Webhook-Secret`을 `NOTION_WEBHOOK_SECRET`과 상수 시간 비교한다. 다르면 401.
- 본문에서 페이지 id를 꺼낸다. Notion 버튼 웹훅의 정확한 본문 구조는 첫 요청을 로그로 확인해서 맞춘다.
- GitHub `repository_dispatch`(event `translate-page`, payload `{pageId}`)를 보내고 202로 응답한다. 번역은 여기서 하지 않는다(실행 시간 제한).

## 7. 사이트 변경

### 라우팅
Next.js 내장 i18n은 쓰지 않는다. 내장 i18n을 켜면 모든 페이지(카테고리, 태그 등)에 `/en` 버전이 생겨 한국어 내용이 영어 URL로 노출된다. 대신 페이지를 직접 만든다.
- `src/pages/en/index.tsx`: 영어 글 목록(번역된 글만)
- `src/pages/en/[slug].tsx`: 영어 글. 기존 `[slug].tsx`와 같은 방식(최신 일부만 미리 렌더링, 나머지 `fallback: "blocking"`)

### 목록과 필터
- `filterPosts`(또는 `getPosts` 이후 단계)에서 언어를 구분한다. 기존 한국어 화면, 사이트맵의 한국어 항목, 검색 인덱스, 잔디, 이전/다음 글, 시리즈, 태그·카테고리 집계에는 영어 글이 들어가지 않는다.
- 영어 글 페이지의 이전/다음 글은 영어 글끼리 연결한다. 시리즈 캐러셀, 태그·카테고리 링크는 영어 페이지에서 숨긴다(영어 목록 페이지가 없으므로).

### SEO
- 원문과 번역 양쪽에 `<link rel="alternate" hreflang="ko">`, `hreflang="en"`, `hreflang="x-default"`(한국어)를 넣는다.
- canonical은 각 페이지 자기 자신
- `<html lang>`: `/en` 아래는 `en`, 나머지는 `ko`. `_document`에서 경로로 판단한다.
- `og:locale`: `en_US` / `ko_KR`
- JSON-LD `inLanguage`, `url`
- 사이트맵에 `/en` URL과 `xhtml:link` alternate 추가
- 메타 설명: 영어 요약, 없으면 영어 본문 앞부분

### 언어 토글
- 글 헤더에 `한국어 | English` 링크. 번역이 있을 때만 보인다.
- `/en` 목록 상단에 한국어 홈 링크

### 댓글
utterances가 지금 글 제목(`og:title`)으로 이슈를 찾는다. 영어 페이지에서는 **원문 한국어 제목**을 이슈 키로 넘겨 원문과 같은 스레드를 쓰게 한다. `site.config.js`의 `issue-term` 설정이 컴포넌트 값을 덮어쓰고 있으므로 이 순서를 고친다.

### UI 문구
영어 페이지에 나오는 컴포넌트(목차, 이전/다음 글, 날짜 형식, 404 등)의 하드코딩된 한국어를 언어별 사전으로 바꾼다. 영어 화면에 나오지 않는 컴포넌트(피드 필터, 잔디 등)는 바꾸지 않는다.

## 8. GitHub Actions (`.github/workflows/translate.yml`)

- 트리거: `repository_dispatch`(`translate-page`), `workflow_dispatch`(수동 재실행용, 페이지 id 입력). cron은 두지 않는다.
- 단계: checkout → Node 설치 → `npm ci` → Claude Code 설치 → `npm run translate ...`
- 같은 페이지에 대한 실행이 겹치지 않게 `concurrency`를 건다.
- 권한: `contents: read`, `issues: write`(실행 알림 댓글)

## 9. 설정값

| 위치 | 이름 | 상태 |
|---|---|---|
| Vercel | `NOTION_WEBHOOK_SECRET` | 완료 |
| Notion 발행하기 버튼 | 웹훅 URL, `X-Webhook-Secret` 헤더 | 완료 |
| Vercel | `GITHUB_DISPATCH_TOKEN` (이 저장소 Contents 쓰기 권한만 있는 fine-grained PAT) | 필요 |
| GitHub secret | `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token`으로 발급) | 필요 |
| GitHub secret | `NOTION_TOKEN` (통합 토큰, DB 쓰기 권한) | 필요 |
| GitHub secret | `TOKEN_FOR_REVALIDATE` (Vercel 값과 동일) | 필요 |

## 10. 출시 순서

1. Notion 스키마 추가, 스크립트 구현, 로컬에서 글 1~2편 번역해서 렌더링 확인
2. 사이트 변경(`/en` 라우트, hreflang, 토글, 댓글, 목록 필터) 배포
3. 웹훅 API와 GitHub Actions 연결, 실제 글 하나로 버튼 흐름 확인
4. 로컬에서 기존 글 일괄 번역 (`--all --apply`). 한도에 걸리면 한도가 풀린 뒤 다시 실행
5. 2~4주 뒤 Search Console에서 영어 페이지 색인과 노출 확인

## 11. 구현자 재량

- 해시 계산 방식, 조각 크기, 재시도 간격
- 서식 태그의 정확한 표기
- 영어 slug 생성 규칙의 세부 사항
- `/en/[slug]`에서 미리 렌더링할 개수
- 사전(UI 문구) 파일 구조
