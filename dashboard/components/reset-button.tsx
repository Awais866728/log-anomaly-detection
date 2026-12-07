"use client"

import { RotateCcw } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { resetDetector } from "@/lib/detector"

// Clears the detection service (logs, alerts, model counters) so the next source can be tested on its own
export function ResetButton() {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const onClick = async () => {
    if (!window.confirm("Clear all logs, alerts and model counters in the detection service and start a clean test?")) return
    setBusy(true)
    setFailed(false)
    try {
      await resetDetector()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button variant="outline" size="sm" onClick={onClick} disabled={busy} title="Start a clean test">
      <RotateCcw />
      {failed ? "Reset failed" : "Reset"}
    </Button>
  )
}
