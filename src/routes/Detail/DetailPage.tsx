import Head from "next/head"
import { CONFIG } from "site.config"
import Detail from "src/routes/Detail"
import CustomError from "src/routes/Error"
import MetaConfig from "src/components/MetaConfig"
import usePostQuery from "src/hooks/usePostQuery"
import { NextPageWithLayout } from "src/types"
import { buildAlternateLinks, postPath } from "src/libs/i18n"

const DetailPage: NextPageWithLayout = () => {
  const post = usePostQuery()

  if (!post) return <CustomError />

  const image =
    post.thumbnail ||
    `${CONFIG.ogImageGenerateURL}/${encodeURIComponent(post.title)}.png`

  const date = post.date?.start_date || post.createdTime || ""
  const isArticle = post.type[0] === "Post"
  const lang = post.language

  const meta = {
    title: post.title,
    date: new Date(date).toISOString(),
    image: image,
    description: post.metaDescription ?? post.summary ?? "",
    type: isArticle ? "article" : "website",
    url: `${CONFIG.link}${postPath(lang, post.slug)}`,
    locale: lang === "en" ? "en_US" : "ko_KR",
    alternates: buildAlternateLinks(post.alternates),
  } as const

  const blogPostingJsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: meta.title,
    description: meta.description,
    datePublished: meta.date,
    author: {
      "@type": "Person",
      name: CONFIG.profile.name,
      url: CONFIG.link,
    },
    image: meta.image,
    url: meta.url,
    mainEntityOfPage: meta.url,
    inLanguage: lang === "en" ? "en-US" : CONFIG.lang,
  }

  return (
    <>
      <MetaConfig {...meta} />
      {isArticle && (
        <Head>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify(blogPostingJsonLd),
            }}
          />
        </Head>
      )}
      <Detail />
    </>
  )
}

DetailPage.getLayout = (page) => {
  return <>{page}</>
}

export default DetailPage
