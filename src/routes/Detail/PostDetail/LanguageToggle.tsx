import styled from "@emotion/styled"
import Link from "next/link"
import React from "react"
import { Lang, postPath, t } from "src/libs/i18n"
import { TAlternates } from "src/libs/i18n/translations"

type Props = {
  alternates: TAlternates | null
  current: Lang
}

// "🇰🇷 한국어 | 🇺🇸 English" under the title, shown only when both versions exist.
const LanguageToggle: React.FC<Props> = ({ alternates, current }) => {
  if (!alternates?.en) return null
  const items: { lang: Lang; slug: string; label: string; flag: string }[] = [
    { lang: "ko", slug: alternates.ko, label: t(current, "readInKorean"), flag: "🇰🇷" },
    { lang: "en", slug: alternates.en, label: t(current, "readInEnglish"), flag: "🇺🇸" },
  ]
  return (
    <StyledWrapper aria-label="Language">
      {items.map((item, i) => (
        <React.Fragment key={item.lang}>
          {i > 0 && <span className="sep">|</span>}
          {item.lang === current ? (
            <strong aria-current="page">
              <Flag>{item.flag}</Flag>
              {item.label}
            </strong>
          ) : (
            <Link href={postPath(item.lang, item.slug)} hrefLang={item.lang} lang={item.lang}>
              <Flag>{item.flag}</Flag>
              {item.label}
            </Link>
          )}
        </React.Fragment>
      ))}
    </StyledWrapper>
  )
}

export default LanguageToggle

const Flag: React.FC<{ children: string }> = ({ children }) => (
  <span className="flag" aria-hidden="true">
    {children}
  </span>
)

const StyledWrapper = styled.nav`
  display: flex;
  gap: 0.5rem;
  margin-top: 0.75rem;
  font-size: 0.875rem;
  color: ${({ theme }) => theme.colors.gray11};
  strong {
    color: ${({ theme }) => theme.colors.gray12};
  }
  a:hover {
    text-decoration: underline;
  }
  .flag {
    margin-right: 0.25rem;
  }
  .sep {
    color: ${({ theme }) => theme.colors.gray8};
  }
`
