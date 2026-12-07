import { Badge } from "@/components/ui/badge"
import type { Alert } from "@/lib/types"

// How many of the source's models flagged the window: more models agreeing = a stronger alert
export function agreement(alert: Alert) {
  const verdicts = alert.verdicts ?? []
  return { flagged: verdicts.filter((v) => v.flagged).length, total: verdicts.length }
}

export function AgreementBadge({ alert }: { alert: Alert }) {
  const { flagged, total } = agreement(alert)
  if (total === 0 || flagged === 0) return null // older alerts without verdicts, and new-template-only alerts
  return (
    <Badge variant="outline" className="tabular-nums" title={`${flagged} of the ${total} models of this source flagged the window`}>
      {flagged} of {total} models
    </Badge>
  )
}
