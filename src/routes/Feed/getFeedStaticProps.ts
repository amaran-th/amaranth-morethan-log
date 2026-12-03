import { GetStaticPaths, GetStaticProps } from "next"
import { CONFIG } from "site.config"
import { getPosts } from "src/apis"
import { FeedParams, FeedProps, buildFeed, feedCounterpart } from "src/libs/feed/buildFeed"
import type { Lang } from "src/libs/i18n"
import { filterPosts } from "src/libs/utils/notion"

export type FeedPageProps = FeedProps & {
  lang: Lang
  // Where the header's language switch leads.
  languageSwitch: string
}

// List pages are rendered on first request and then kept fresh by ISR, so a
// build does not read Notion once per list page.
export const getFeedStaticPaths: GetStaticPaths = async () => ({ paths: [], fallback: "blocking" })

const feedStaticProps =
  (lang: Lang): GetStaticProps<FeedPageProps> =>
  async ({ params }) => {
    const posts = await getPosts()
    const feedParams = (params ?? {}) as FeedParams
    const result = buildFeed(filterPosts(posts, { lang }), feedParams, lang)
    const revalidate = CONFIG.revalidateTime
    if (result.kind === "notFound") return { notFound: true, revalidate }
    if (result.kind === "redirect") return { redirect: { destination: result.destination, permanent: true } }
    const other: Lang = lang === "en" ? "ko" : "en"
    const languageSwitch = feedCounterpart(filterPosts(posts, { lang: other }), feedParams, other)
    return { props: { ...result.props, lang, languageSwitch }, revalidate }
  }

export const getFeedStaticProps = feedStaticProps("ko")
export const getEnglishFeedStaticProps = feedStaticProps("en")
