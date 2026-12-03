import Head from "next/head"
import { CONFIG } from "site.config"
import MetaConfig from "src/components/MetaConfig"
import { categorySlug, feedPath } from "src/libs/feed"
import Feed from "src/routes/Feed"
import { FeedPageProps } from "src/routes/Feed/getFeedStaticProps"
import { label } from "src/libs/i18n/labels"
import { NextPageWithLayout } from "src/types"

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: CONFIG.blog.title,
  alternateName: ["아마란스 로그", `${CONFIG.profile.name} 블로그`, new URL(CONFIG.link).host],
  url: `${CONFIG.link}/`,
}

function feedTitle({ filter, page, lang }: FeedPageProps) {
  const en = lang === "en"
  const parts = [
    filter.tag && `#${label(lang, filter.tag)}`,
    filter.series && (en ? `${label(lang, filter.series)} series` : `${filter.series} 시리즈`),
    filter.category && categorySlug(label(lang, filter.category)),
  ].filter(Boolean)
  const base = parts.length ? parts.join(" · ") : undefined
  if (page > 1) return en ? `${base ?? "All posts"} - Page ${page}` : `${base ?? "전체 글"} - ${page}페이지`
  return base ?? CONFIG.blog.title
}

// The two home pages are each other's translation; other lists are not paired.
const HOME_ALTERNATES = [
  { hreflang: "ko", href: `${CONFIG.link}/` },
  { hreflang: "en", href: `${CONFIG.link}/en` },
  { hreflang: "x-default", href: `${CONFIG.link}/` },
]

const FeedPage: NextPageWithLayout<FeedPageProps> = (props) => {
  const en = props.lang === "en"
  const path = feedPath(props.filter, props.page, props.lang)
  const isHome = path === "/" || path === "/en"
  return (
    <>
      <MetaConfig
        title={feedTitle(props)}
        description={en ? "Development notes" : CONFIG.blog.description}
        image={CONFIG.blog.image}
        type="website"
        url={path === "/" ? CONFIG.link : `${CONFIG.link}${path}`}
        locale={en ? "en_US" : "ko_KR"}
        alternates={isHome ? HOME_ALTERNATES : []}
      />
      {path === "/" && (
        <Head>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
          />
        </Head>
      )}
      <Feed {...props} />
    </>
  )
}

export default FeedPage
