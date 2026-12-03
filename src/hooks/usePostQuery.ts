import { useQuery } from "@tanstack/react-query"
import { useRouter } from "next/router"
import { postQueryKey } from "src/libs/i18n"
import { PostDetail } from "src/types"

const usePostQuery = () => {
  const router = useRouter()
  const { slug } = router.query
  const lang = router.pathname.startsWith("/en/") ? "en" : "ko"
  const { data } = useQuery<PostDetail>({
    queryKey: postQueryKey(lang, `${slug}`),
    enabled: false,
  })

  return data
}

export default usePostQuery
