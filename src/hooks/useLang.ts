import { useRouter } from "next/router"
import type { Lang } from "src/libs/i18n"

// English pages all live under /en.
const useLang = (): Lang => {
  const { pathname } = useRouter()
  return pathname === "/en" || pathname.startsWith("/en/") ? "en" : "ko"
}

export default useLang
