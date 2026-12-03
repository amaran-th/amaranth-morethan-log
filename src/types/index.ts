import { NextPage } from "next"
import { AppProps } from "next/app"
import { ExtendedRecordMap } from "notion-types"
import { ReactElement, ReactNode } from "react"
import type { TAdjacentPosts } from "src/libs/feed/adjacent"
import type { TSeries } from "src/libs/feed/series"
import type { Lang } from "src/libs/i18n"
import type { TAlternates } from "src/libs/i18n/translations"

// TODO: refactor types
export type NextPageWithLayout<PageProps = {}> = NextPage<PageProps> & {
  getLayout?: (page: ReactElement) => ReactNode
}

export type AppPropsWithLayout = AppProps & {
  Component: NextPageWithLayout
}

export type TPostStatus = "Private" | "Public" | "PublicOnDetail"
export type TPostType = "Post" | "Paper" | "Page"

export type TPost = {
  id: string
  date: { start_date: string }
  type: TPostType[]
  slug: string
  tags?: string[]
  category?: string[]
  series?: string[]
  summary?: string
  author?: {
    id: string
    name: string
    profile_photo?: string
  }[]
  title: string
  status: TPostStatus[]
  createdTime: string
  fullWidth: boolean
  thumbnail?: string
  lang?: string[]
  sourceId?: string
}

export type PostDetail = TPost & {
  recordMap: ExtendedRecordMap
  adjacent?: TAdjacentPosts
  seriesNav?: TSeries | null
  metaDescription?: string
  language: Lang
  alternates: TAlternates | null
  commentTerm: string
}

export type TPosts = TPost[]

export type TTags = {
  [tagName: string]: number
}
export type TCategories = {
  [category: string]: number
}

export type SchemeType = "light" | "dark"
