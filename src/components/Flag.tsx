import React from "react"
import { Lang } from "src/libs/i18n"

// Small flags drawn inline: flag emoji show as letters ("KR") on Windows.
// Both are drawn on the same 36×24 box so the toggle stays even.

const BARS = [-10, -11.5, -13]

// One trigram of the Korean flag; `broken` marks the bars split in the middle.
const Trigram: React.FC<{ angle: number; broken: boolean[] }> = ({ angle, broken }) => (
  <g transform={`translate(18 12) rotate(${angle})`}>
    {BARS.map((y, i) =>
      broken[i] ? (
        <React.Fragment key={i}>
          <rect x={-3} y={y} width={2.6} height={1} />
          <rect x={0.4} y={y} width={2.6} height={1} />
        </React.Fragment>
      ) : (
        <rect key={i} x={-3} y={y} width={6} height={1} />
      )
    )}
  </g>
)

const Korea = () => (
  <>
    <rect width="36" height="24" fill="#fff" />
    <g transform="rotate(33.69 18 12)">
      <circle cx="18" cy="12" r="6" fill="#0047a0" />
      <path d="M12 12a6 6 0 0 1 12 0a3 3 0 0 0-6 0a3 3 0 0 1-6 0z" fill="#cd2e3a" />
    </g>
    <g fill="#000">
      <Trigram angle={-56.31} broken={[false, false, false]} />
      <Trigram angle={56.31} broken={[true, false, true]} />
      <Trigram angle={123.69} broken={[true, true, true]} />
      <Trigram angle={-123.69} broken={[false, true, false]} />
    </g>
  </>
)

const STRIPE = 24 / 13

const UnitedStates = () => (
  <>
    <rect width="36" height="24" fill="#fff" />
    {Array.from({ length: 7 }, (_, i) => (
      <rect key={i} y={i * 2 * STRIPE} width="36" height={STRIPE} fill="#b22234" />
    ))}
    <rect width="14.4" height={STRIPE * 7} fill="#3c3b6e" />
    <g fill="#fff">
      {Array.from({ length: 4 }, (_, row) =>
        Array.from({ length: 5 }, (_, col) => (
          <circle key={`${row}-${col}`} cx={1.6 + col * 2.8 + (row % 2) * 0.7} cy={1.8 + row * 3} r="0.6" />
        ))
      )}
    </g>
  </>
)

const Flag: React.FC<{ lang: Lang }> = ({ lang }) => (
  <svg className="flag" viewBox="0 0 36 24" width="18" height="12" aria-hidden="true" focusable="false">
    {lang === "ko" ? <Korea /> : <UnitedStates />}
    <rect width="36" height="24" fill="none" stroke="rgba(0,0,0,0.25)" strokeWidth="1" />
  </svg>
)

export default Flag
