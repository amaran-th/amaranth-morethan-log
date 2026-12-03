import FeedPage from "src/routes/Feed/FeedPage"
import { getFeedStaticPaths, getEnglishFeedStaticProps } from "src/routes/Feed/getFeedStaticProps"

export const getStaticPaths = getFeedStaticPaths
export const getStaticProps = getEnglishFeedStaticProps
export default FeedPage
