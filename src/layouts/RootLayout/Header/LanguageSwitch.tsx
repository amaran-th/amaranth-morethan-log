import styled from "@emotion/styled"
import Link from "next/link"
import React from "react"
import Flag from "src/components/Flag"
import useLang from "src/hooks/useLang"
import { Lang } from "src/libs/i18n"

type Props = {
  // The page's counterpart in the other language; its home when unknown.
  href?: string
}

const ITEMS: { lang: Lang; label: string }[] = [
  { lang: "ko", label: "KO" },
  { lang: "en", label: "EN" },
]

const LanguageSwitch: React.FC<Props> = ({ href }) => {
  const current = useLang()
  const target = href ?? (current === "en" ? "/" : "/en")
  return (
    <StyledWrapper aria-label="Language">
      {ITEMS.map((item) =>
        item.lang === current ? (
          <strong key={item.lang} aria-current="true">
            <Flag lang={item.lang} />
            {item.label}
          </strong>
        ) : (
          <Link key={item.lang} href={target} hrefLang={item.lang} lang={item.lang}>
            <Flag lang={item.lang} />
            {item.label}
          </Link>
        )
      )}
    </StyledWrapper>
  )
}

export default LanguageSwitch

const StyledWrapper = styled.nav`
  display: flex;
  gap: 0.5rem;
  font-size: 0.75rem;
  color: ${({ theme }) => theme.colors.gray10};
  a,
  strong {
    display: inline-flex;
    align-items: center;
  }
  strong {
    color: ${({ theme }) => theme.colors.gray12};
  }
  a {
    opacity: 0.7;
  }
  a:hover {
    opacity: 1;
  }
  .flag {
    margin-right: 0.25rem;
    border-radius: 2px;
  }
`
