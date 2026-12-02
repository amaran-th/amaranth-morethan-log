import {
  slate,
  red,
  green,
  slateDark,
  redDark,
  greenDark,
  indigo,
  indigoDark,
} from "@radix-ui/colors"

// Palette built around the profile character:
//   body  #91B1E2 · belly #CDDFFC · outline #516AA6 · face #393939
// The `blue` scale keeps Radix's 12-step roles (1–2 backgrounds, 3–5 component
// fills, 6–8 borders, 9–10 solid accents, 11–12 text) so existing usages map over.
const brand = {
  blue1: "#FBFCFF",
  blue2: "#F4F8FF",
  blue3: "#EAF1FE",
  blue4: "#DFEAFD",
  blue5: "#CDDFFC",
  blue6: "#BDD2F5",
  blue7: "#A9C3EC",
  blue8: "#91B1E2",
  blue9: "#7B9DD8",
  blue10: "#6A8CC9",
  blue11: "#516AA6",
  blue12: "#2B3A63",
}

const brandDark = {
  blue1: "#10131B",
  blue2: "#151A26",
  blue3: "#1B2338",
  blue4: "#212C47",
  blue5: "#283555",
  blue6: "#304066",
  blue7: "#3C4F7D",
  blue8: "#516AA6",
  blue9: "#91B1E2",
  blue10: "#A3BFEA",
  blue11: "#B4CDF5",
  blue12: "#E3EDFE",
}

// Blue-tinted neutrals (Radix slate) exposed under the existing `gray` keys.
const asGray = (scale: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(scale).map(([key, value]) => [
      key.replace(/^slate/, "gray"),
      value,
    ])
  ) as Record<`gray${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12}`, string>

export type Colors = typeof colors.light & typeof colors.dark

export const colors = {
  light: {
    ...indigo,
    ...asGray(slate),
    ...brand,
    ...red,
    ...green,
  },
  dark: {
    ...indigoDark,
    ...asGray(slateDark),
    ...brandDark,
    ...redDark,
    ...greenDark,
  },
}
