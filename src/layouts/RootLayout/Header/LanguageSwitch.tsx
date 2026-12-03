import styled from "@emotion/styled"
import Link from "next/link"
import { useRouter } from "next/router"
import React, { useEffect, useRef, useState } from "react"
import { MdExpandMore } from "react-icons/md"
import Flag from "src/components/Flag"
import useLang from "src/hooks/useLang"
import { Lang } from "src/libs/i18n"

type Props = {
  // The page's counterpart in the other language; its home when unknown.
  href?: string
}

const LABELS: Record<Lang, string> = { ko: "KR", en: "EN" }
const NAMES: Record<Lang, string> = { ko: "한국어", en: "English" }
const LANGS: Lang[] = ["ko", "en"]

// A dropdown of the two languages. The options are links, so crawlers see the
// counterpart page too.
const LanguageSwitch: React.FC<Props> = ({ href }) => {
  const current = useLang()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const target = href ?? (current === "en" ? "/" : "/en")

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    window.addEventListener("click", onClick)
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("click", onClick)
      window.removeEventListener("keydown", onKey)
    }
  }, [open])

  useEffect(() => setOpen(false), [router.asPath])

  return (
    <StyledWrapper ref={ref}>
      <button
        type="button"
        className="current"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Language: ${NAMES[current]}`}
        onClick={() => setOpen((v) => !v)}
      >
        <Flag lang={current} />
        {LABELS[current]}
        <MdExpandMore aria-hidden />
      </button>
      {open && (
        <ul className="menu">
          {LANGS.map((lang) => (
            <li key={lang}>
              {lang === current ? (
                <span className="item" aria-current="true" onClick={() => setOpen(false)}>
                  <Flag lang={lang} />
                  {NAMES[lang]}
                </span>
              ) : (
                <Link className="item" href={target} hrefLang={lang} lang={lang}>
                  <Flag lang={lang} />
                  {NAMES[lang]}
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </StyledWrapper>
  )
}

export default LanguageSwitch

const StyledWrapper = styled.div`
  position: relative;
  font-size: 0.75rem;

  .flag {
    margin-right: 0.3rem;
    border-radius: 2px;
  }
  .current {
    display: inline-flex;
    align-items: center;
    padding: 0.25rem 0.375rem;
    border-radius: 0.5rem;
    color: ${({ theme }) => theme.colors.gray12};
    cursor: pointer;
    :hover {
      background-color: ${({ theme }) => theme.colors.gray4};
    }
  }
  .menu {
    position: absolute;
    right: 0;
    top: calc(100% + 0.25rem);
    z-index: 40;
    min-width: 7.5rem;
    padding: 0.25rem;
    border-radius: 0.75rem;
    background-color: ${({ theme }) => theme.colors.blue2};
    box-shadow:
      0 4px 6px -1px rgba(0, 0, 0, 0.1),
      0 2px 4px -1px rgba(0, 0, 0, 0.06);
  }
  .item {
    display: flex;
    align-items: center;
    padding: 0.375rem 0.5rem;
    border-radius: 0.5rem;
    white-space: nowrap;
    color: ${({ theme }) => theme.colors.gray11};
    cursor: pointer;
    :hover {
      background-color: ${({ theme }) => theme.colors.gray4};
    }
    &[aria-current="true"] {
      font-weight: 700;
      color: ${({ theme }) => theme.colors.gray12};
    }
  }
`
