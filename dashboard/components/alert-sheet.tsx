"use client"

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"

import { chartConfigFor, SeriesLegend, type Series } from "@/components/chart-series"
import { AgreementBadge } from "@/components/agreement-badge"
import { StatusBadge } from "@/components/status-badge"
import { ChartContainer, ChartLegend, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Alert, ModelVerdict } from "@/lib/types"

const SERIES: Series[] = [
  { key: "count", label: "In this window", style: 0 },
  { key: "normalCount", label: "Normal", style: 3 },
]
const chartConfig = chartConfigFor(SERIES)

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-medium">{title}</h3>
      {children}
    </section>
  )
}

// a score next to its threshold: Random Forest probability, PCA / Isolation Forest score, LSTM share of unexpected events
function formatScore(v: number) {
  return Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(3)
}

// what each model looks at, and when it flags a window
const CHECKS: Record<string, string> = {
  PCA: "checks the mix of event counts; flags if the pattern can't be rebuilt from normal windows (score > threshold)",
  "Isolation Forest": "checks how rare the event counts are; flags if the window is easier to isolate than normal ones (score > threshold)",
  "Random Forest": "learned from labelled failures; flags if its anomaly probability ≥ 0.5",
  LSTM: "checks the order of events; flags if an event is outside its top-k predictions",
}

// only the models that flagged the window
function VerdictTable({ verdicts }: { verdicts: ModelVerdict[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Model</TableHead>
          <TableHead className="text-right">Score</TableHead>
          <TableHead className="text-right">Threshold</TableHead>
          <TableHead className="text-right">Above normal</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {verdicts.map((v) => (
          <TableRow key={v.model}>
            <TableCell className="whitespace-normal">
              <p className="font-medium">{v.model}</p>
              <p className="text-xs text-muted-foreground">
                {v.setting ? `${v.setting}: ` : ""}
                {CHECKS[v.model] ?? "flags if score > threshold"}
              </p>
            </TableCell>
            <TableCell className="text-right tabular-nums">{formatScore(v.score)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatScore(v.threshold)}</TableCell>
            <TableCell className="text-right tabular-nums">{Math.round(v.probability * 100)}%</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function formatTime(iso?: string | null) {
  return iso ? new Date(iso).toISOString().replace("T", " ").replace("Z", " UTC") : "-"
}

// Label / value pairs for the summary grid; detection-service fields only when present
function summaryItems(alert: Alert): [string, string][] {
  const items: [string, string][] = [
    ["Service", alert.source],
    ["Time window", alert.window],
    ["Model", alert.setting ? `${alert.model} (${alert.setting})` : alert.model],
    [alert.model === "Random Forest" ? "Anomaly probability" : "Anomaly score (share of normal windows below)", `${Math.round(alert.probability * 100)}%`],
  ]
  if (alert.alertTime) {
    items.push(
      ["Last log line", formatTime(alert.lastLineTime)],
      ["Alert produced", formatTime(alert.alertTime)],
      ["Latency (stream to alert)", `${alert.latencyMs?.toLocaleString("en-US")} ms`],
      ["Flagged by", alert.flaggedBy?.length ? alert.flaggedBy.join(", ") : "unseen-event rule only"]
    )
  }
  const ips = alert.entities?.ips ?? []
  const users = alert.entities?.users ?? []
  if (ips.length) items.push(["Most frequent IP addresses", ips.map(([ip, n]) => `${ip} (${n})`).join(", ")])
  if (users.length) items.push(["Users in these lines", users.map(([u, n]) => `${u} (${n})`).join(", ")])
  if (alert.trueLabel != null) items.push(["True label (replay)", alert.trueLabel ? "anomaly" : "normal"])
  else if (alert.source === "openssh (replay)" || alert.source === "apache (replay)")
    items.push(["True label (replay)", "none: this dataset has no labels"])
  return items
}

export function AlertSheet({ alert, onClose }: { alert: Alert | null; onClose: () => void }) {
  const flagged = alert?.verdicts?.filter((v) => v.flagged) ?? []
  const notFlagged = alert?.verdicts?.filter((v) => !v.flagged).map((v) => v.model) ?? []
  return (
    <Sheet open={alert !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto data-[side=right]:sm:max-w-xl">
        {alert && (
          <>
            <SheetHeader className="pr-10">
              <SheetTitle>{alert.reason}</SheetTitle>
              <SheetDescription className="flex gap-2 pt-1">
                <StatusBadge tone={alert.severity} label={alert.level ?? alert.severity} />
                <AgreementBadge alert={alert} />
                <StatusBadge tone={alert.status === "open" ? "neutral" : "healthy"} label={alert.status} />
              </SheetDescription>
            </SheetHeader>
            <div className="space-y-6 px-4 pb-6">
              <Section title="Summary">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  {summaryItems(alert).map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
              </Section>

              <Section title="Why this alert">
                {alert.summary && <p className="text-sm leading-relaxed">{alert.summary}</p>}
                <ChartContainer config={chartConfig} className="aspect-auto h-56 w-full">
                  <BarChart data={alert.events.map((e, i) => ({ ...e, rank: `#${i + 1}` }))} layout="vertical" margin={{ left: 0, right: 12 }}>
                    <CartesianGrid horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
                    <YAxis type="category" dataKey="rank" tickLine={false} axisLine={false} width={28} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ChartLegend content={<SeriesLegend series={SERIES} shape="box" />} />
                    {SERIES.map((s) => (
                      <Bar key={s.key} dataKey={s.key} fill={`var(--color-${s.key})`} radius={2} isAnimationActive={false} />
                    ))}
                  </BarChart>
                </ChartContainer>
                <ol className="space-y-3 text-sm">
                  {alert.events.map((event, i) => (
                    <li key={event.label} className="flex gap-2">
                      <span className="text-muted-foreground tabular-nums">#{i + 1}</span>
                      <div className="min-w-0 space-y-0.5">
                        <p>
                          <span className="font-medium">{event.label}</span>
                          {event.unseen && <span className="text-warning"> (new template)</span>}
                          {event.unexpected != null && (
                            <span className="text-critical">
                              {" "}
                              (not expected by the LSTM {event.unexpected} {event.unexpected === 1 ? "time" : "times"})
                            </span>
                          )}{" "}
                          {event.missing ? (
                            <strong>expected but missing</strong>
                          ) : (
                            <>
                              appeared <strong className="tabular-nums">{event.count.toLocaleString("en-US")}</strong>{" "}
                              {event.count === 1 ? "time" : "times"}
                            </>
                          )}{" "}
                          <span className="text-muted-foreground">
                            (normal: about {event.normalCount.toLocaleString("en-US", { maximumFractionDigits: 1 })}
                            {event.shap != null && `, SHAP ${event.shap >= 0 ? "+" : ""}${event.shap.toFixed(3)}`})
                          </span>
                        </p>
                        <code className="block font-mono text-xs break-words text-muted-foreground">{event.template}</code>
                      </div>
                    </li>
                  ))}
                </ol>
              </Section>

              {flagged.length > 0 && (
                <Section title={`Models that flagged this window (${flagged.length} of ${alert.verdicts?.length})`}>
                  <VerdictTable verdicts={flagged} />
                  <p className="text-xs text-muted-foreground">
                    Above normal: share of normal training windows that scored lower (for Random Forest: its probability).
                    {notFlagged.length > 0 &&
                      ` Also checked, not flagged: ${notFlagged.join(", ")}. Each model looks at a different property of the window, so a problem can be visible to one and not another.`}
                  </p>
                </Section>
              )}

              <Section title="Raw log lines">
                {/* one log line per row; long lines scroll sideways inside the box */}
                <pre className="max-h-64 overflow-auto rounded-md border bg-muted/50 p-3 font-mono text-xs leading-relaxed whitespace-pre">
                  {alert.logLines.join("\n")}
                </pre>
              </Section>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
