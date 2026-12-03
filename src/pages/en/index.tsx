import { GetStaticProps } from "next"
import { CONFIG } from "site.config"
import { getPosts } from "src/apis"
import MetaConfig from "src/components/MetaConfig"
import { t } from "src/libs/i18n"
import { filterPosts } from "src/libs/utils/notion"
import EnglishFeed, { TEnglishPostItem } from "src/routes/EnglishFeed"
import { NextPageWithLayout } from "src/types"

type Props = { posts: TEnglishPostItem[] }

export const getStaticProps: GetStaticProps<Props> = async () => {
  const posts = filterPosts(await getPosts(), { lang: "en" }).map((post) => ({
    slug: post.slug,
    title: post.title,
    summary: post.summary ?? "",
    date: post.date?.start_date || post.createdTime,
  }))
  return { props: { posts }, revalidate: CONFIG.revalidateTime }
}

const EnglishHomePage: NextPageWithLayout<Props> = ({ posts }) => (
  <>
    <MetaConfig
      title={t("en", "englishHomeTitle")}
      description={t("en", "englishHomeDescription")}
      type="website"
      url={`${CONFIG.link}/en`}
      locale="en_US"
    />
    <EnglishFeed posts={posts} />
  </>
)

export default EnglishHomePage
