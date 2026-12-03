import styled from "@emotion/styled"
import { useRouter } from "next/router"
import React from "react"
import useLang from "src/hooks/useLang"
import { feedPath } from "src/libs/feed"
import { label } from "src/libs/i18n/labels"

type Props = {
  children: string
}

const Tag: React.FC<Props> = ({ children }) => {
  const router = useRouter()
  const lang = useLang()

  const handleClick = (value: string) => {
    router.push(feedPath({ tag: value }, 1, lang))
  }
  return (
    <StyledWrapper onClick={() => handleClick(children)}>
      {label(lang, children)}
    </StyledWrapper>
  )
}

export default Tag

const StyledWrapper = styled.div`
  padding-top: 0.25rem;
  padding-bottom: 0.25rem;
  padding-left: 0.5rem;
  padding-right: 0.5rem;
  border-radius: 50px;
  font-size: 0.75rem;
  line-height: 1rem;
  font-weight: 400;
  color: ${({ theme }) => theme.colors.gray10};
  background-color: ${({ theme }) => theme.colors.gray5};
  cursor: pointer;
`
