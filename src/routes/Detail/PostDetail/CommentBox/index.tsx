import dynamic from "next/dynamic"
import { CONFIG } from "site.config"
import { PostDetail } from "src/types"

const UtterancesComponent = dynamic(
  () => {
    return import("./Utterances")
  },
  { ssr: false }
)

type Props = {
  data: PostDetail
}

const CommentBox: React.FC<Props> = ({ data }) => {
  return (
    <div>
      {CONFIG.utterances.enable && <UtterancesComponent issueTerm={data.commentTerm} />}
    </div>
  )
}

export default CommentBox
