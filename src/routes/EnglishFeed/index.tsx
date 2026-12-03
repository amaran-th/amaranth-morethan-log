import styled from "@emotion/styled"
import Link from "next/link"
import React from "react"
import { dateLocale, postPath, t } from "src/libs/i18n"
import { formatDate } from "src/libs/utils"

export type TEnglishPostItem = { slug: string; title: string; summary: string; date: string }

type Props = { posts: TEnglishPostItem[] }

// The English home: every translated post, newest first. The Korean feed's
// filters, series and activity grass have no English counterpart.
const EnglishFeed: React.FC<Props> = ({ posts }) => (
  <StyledWrapper lang="en">
    <header>
      <h1>{t("en", "englishHomeTitle")}</h1>
      <p>{t("en", "englishHomeDescription")}</p>
      <Link href="/" hrefLang="ko" lang="ko">
        {t("en", "koreanHome")}
      </Link>
    </header>
    <ol>
      {posts.map((post) => (
        <li key={post.slug}>
          <Link href={postPath("en", post.slug)}>
            <h2>{post.title}</h2>
            <time dateTime={post.date}>{formatDate(post.date, dateLocale("en"))}</time>
            {post.summary && <p>{post.summary}</p>}
          </Link>
        </li>
      ))}
    </ol>
  </StyledWrapper>
)

export default EnglishFeed

const StyledWrapper = styled.div`
  max-width: 42rem;
  margin: 0 auto;
  padding: 2rem 1rem;

  header {
    margin-bottom: 2rem;
    h1 {
      font-size: 1.875rem;
      font-weight: 700;
    }
    p {
      margin: 0.5rem 0;
      color: ${({ theme }) => theme.colors.gray11};
    }
    a {
      font-size: 0.875rem;
      color: ${({ theme }) => theme.colors.gray11};
      text-decoration: underline;
    }
  }
  ol {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  li a {
    display: block;
    padding: 1rem 1.25rem;
    border-radius: 1rem;
    background-color: ${({ theme }) => (theme.scheme === "light" ? "white" : theme.colors.gray4)};
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
    h2 {
      font-size: 1.125rem;
      font-weight: 600;
    }
    time {
      display: block;
      margin-top: 0.25rem;
      font-size: 0.875rem;
      color: ${({ theme }) => theme.colors.gray10};
    }
    p {
      margin-top: 0.5rem;
      color: ${({ theme }) => theme.colors.gray11};
    }
  }
`
