import Link from "next/link"

import { Card, CardContent } from "@/components/ui/card"
import type { Trace } from "@/lib/types"

// Alerts page: one line per source from the model trace; the full table is on the Models page
export function TraceStrip({ trace }: { trace: Trace | null }) {
  if (!trace || trace.sources.length === 0) return null
  return (
    <Card size="sm">
      <CardContent className="space-y-1 text-sm">
        {trace.sources.map((s) => {
          const perModel = s.models
            .filter((m) => !["Any model", "New-template rule", "Any model or new template"].includes(m.model))
            .map((m) => `${m.model} ${m.flagged.toLocaleString("en-US")}`)
            .join(", ")
          return (
            <p key={s.key}>
              <span className="font-mono font-medium">{s.source}</span>
              <span className="text-muted-foreground">
                {" "}
                · {s.windows.toLocaleString("en-US")} windows scored · {s.alerts.toLocaleString("en-US")} alerts · flagged by{" "}
                {perModel}
              </span>
            </p>
          )
        })}
        {trace.waiting ? (
          <p className="text-warning">{trace.waiting.toLocaleString("en-US")} lines still waiting: the detector is catching up.</p>
        ) : null}
        <Link href="/models" className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Full model trace (precision, recall, F1) on the Models page
        </Link>
      </CardContent>
    </Card>
  )
}
