import { GetStaticPropsResult } from "next"
import { QueryClient, dehydrate } from "@tanstack/react-query"
import { CONFIG } from "site.config"
import { getPosts, getRecordMap } from "src/apis"
import { filterPosts } from "src/libs/utils/notion"
import { FilterPostsOptions } from "src/libs/utils/notion/filterPosts"
import { findAdjacentPosts } from "src/libs/feed/adjacent"
import { findSeries } from "src/libs/feed/series"
import { slimRecordMap } from "src/libs/utils/notion/slimRecordMap"
import { buildExcerpt, pickDescription } from "src/libs/utils/notion/excerpt"
import { Lang, postPath, postQueryKey } from "src/libs/i18n"
import { findAlternates, findSource } from "src/libs/i18n/translations"

const detailFilter: FilterPostsOptions = {
  acceptStatus: ["Public", "PublicOnDetail"],
  acceptType: ["Paper", "Post", "Page"],
}

// Prerendering every post makes Notion rate-limit the build until pages pass
// Next's 60s limit and the deploy fails. Prerender only the newest listed
// posts; the rest render on first request and are then cached by ISR.
export const PRERENDER_COUNT = 20

export async function buildPostPaths(lang: Lang) {
  const posts = await getPosts()
  const prefix = lang === "en" ? "/en" : ""
  return {
    paths: filterPosts(posts, { lang })
      .slice(0, PRERENDER_COUNT)
      .map((row) => `${prefix}/${row.slug}`),
    fallback: "blocking" as const,
  }
}

export async function buildPostProps(lang: Lang, slug: string): Promise<GetStaticPropsResult<any>> {
  const posts = await getPosts()
  // A fresh client per page: a shared module-level client kept every post
  // rendered earlier in the same process and dehydrated all of them into this
  // page's props.
  const queryClient = new QueryClient()

  const postDetail = filterPosts(posts, { ...detailFilter, lang }).find((t) => t.slug === slug)
  if (!postDetail) return { notFound: true }
  // Only what the renderer needs goes into the page's data.
  const recordMap = slimRecordMap(await getRecordMap(postDetail.id))

  const isPost = postDetail.type[0] === "Post"
  const listed = filterPosts(posts, { lang })
  const adjacent = isPost ? findAdjacentPosts(listed, postDetail) : {}
  const seriesNav = isPost ? findSeries(listed, postDetail) : null
  // Both versions of a post share the Korean post's comment thread, which
  // utterances finds by the Korean title.
  const commentTerm =
    lang === "en" ? findSource(posts, postDetail)?.title ?? postDetail.title : postDetail.title

  const alternates = findAlternates(posts, postDetail)
  // The header's language switch: the translation, or the other home.
  const counterpart = lang === "en" ? alternates?.ko : alternates?.en
  const languageSwitch = counterpart
    ? postPath(lang === "en" ? "ko" : "en", counterpart)
    : lang === "en" ? "/" : "/en"

  await queryClient.prefetchQuery(postQueryKey(lang, slug), () => ({
    ...postDetail,
    recordMap,
    adjacent,
    seriesNav,
    language: lang,
    alternates,
    commentTerm,
    // Search results show this; stub or empty summaries get the post's opening.
    metaDescription: pickDescription(postDetail.summary, buildExcerpt(recordMap, postDetail.id)),
  }))

  return {
    props: { dehydratedState: dehydrate(queryClient), languageSwitch },
    revalidate: CONFIG.revalidateTime,
  }
}
