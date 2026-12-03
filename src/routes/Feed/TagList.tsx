import styled from "@emotion/styled"
import Link from "next/link"
import React from "react"
import { Emoji } from "src/components/Emoji"
import useLang from "src/hooks/useLang"
import { feedPath } from "src/libs/feed"
import { label } from "src/libs/i18n/labels"
import { TTags } from "src/types"

type Props = {
  tags: TTags
  current?: string
  category?: string
}

const TagList: React.FC<Props> = ({ tags: data, current: currentTag, category }) => {
  const lang = useLang()
  return (
    <StyledWrapper>
      <div className="top">
        <Emoji>🏷️</Emoji> Tags
      </div>
      <div className="list">
        {Object.keys(data).map((key) => (
          <Link
            key={key}
            data-active={key === currentTag}
            // Keeps the chosen category; clicking the active tag clears the tag.
            href={feedPath({ tag: key === currentTag ? undefined : key, category }, 1, lang)}
          >
            {label(lang, key)}
          </Link>
        ))}
      </div>
    </StyledWrapper>
  )
}

export default TagList

const StyledWrapper = styled.div`
  .top {
    display: none;
    padding: 0.25rem;
    margin-bottom: 0.75rem;

    @media (min-width: 1024px) {
      display: block;
    }
  }

  .list {
    display: flex;
    margin-bottom: 1.5rem;
    gap: 0.25rem;
    overflow: scroll;

    scrollbar-width: none;
    -ms-overflow-style: none;
    ::-webkit-scrollbar {
      width: 0;
      height: 0;
    }

    @media (min-width: 1024px) {
      display: block;
    }

    a {
      display: block;
      padding: 0.25rem;
      padding-left: 1rem;
      padding-right: 1rem;
      margin-top: 0.25rem;
      margin-bottom: 0.25rem;
      border-radius: 0.75rem;
      font-size: 0.875rem;
      line-height: 1.25rem;
      color: ${({ theme }) => theme.colors.gray10};
      flex-shrink: 0;
      cursor: pointer;

      :hover {
        background-color: ${({ theme }) => theme.colors.gray4};
      }
      &[data-active="true"] {
        color: ${({ theme }) => theme.colors.gray12};
        background-color: ${({ theme }) => theme.colors.gray4};

        :hover {
          background-color: ${({ theme }) => theme.colors.gray4};
        }
      }
    }
  }
`
