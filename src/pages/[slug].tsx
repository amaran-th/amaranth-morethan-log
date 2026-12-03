import { GetStaticProps } from "next"
import DetailPage from "src/routes/Detail/DetailPage"
import { buildPostPaths, buildPostProps } from "src/libs/post/buildPostProps"

export const getStaticPaths = () => buildPostPaths("ko")

export const getStaticProps: GetStaticProps = (context) =>
  buildPostProps("ko", `${context.params?.slug}`)

export default DetailPage
