"use client"

import { AlertsExplorer } from "@/components/alerts-explorer"
import { ConnectionNotice } from "@/components/connection-notice"
import { TraceStrip } from "@/components/trace-strip"
import { useDetectorFeed, useTrace } from "@/lib/detector"

// Alerts page: alerts from the detection service, updated as they are produced
export function LiveAlerts() {
  const { connection, alerts } = useDetectorFeed()
  const { trace } = useTrace()
  return (
    <>
      <ConnectionNotice connection={connection} />
      <TraceStrip trace={trace} />
      <AlertsExplorer alerts={alerts} />
    </>
  )
}
