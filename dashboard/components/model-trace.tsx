"use client"

import { NoData } from "@/components/no-data"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Trace, TraceModelRow, TraceSource } from "@/lib/types"
import { cn } from "@/lib/utils"

// rows that combine models (not a model of their own): shown muted, below the models
const COMBINED = new Set(["Any model", "New-template rule", "Any model or new template"])

function num(n: number) {
  return n.toLocaleString("en-US")
}

function pct(v: number | null | undefined) {
  return v == null ? "-" : `${(v * 100).toFixed(1)}%`
}

function metric(v: number | null | undefined) {
  return v == null ? "-" : v.toFixed(3)
}

function SourceTrace({ s }: { s: TraceSource }) {
  const facts = [
    `${num(s.lines)} lines`,
    `${num(s.windows)} windows scored`,
    s.labelled ? `${num(s.anomalous_windows)} labelled anomalous` : "no labels",
    `${num(s.windows_with_new_template)} with a new template`,
    `${num(s.alerts)} alerts, ${num(s.new_template_alerts)} new-template alerts shown`,
  ]
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="font-mono text-sm font-medium">{s.source}</h3>
        <p className="text-xs text-muted-foreground">{facts.join(" · ")}</p>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Model</TableHead>
            <TableHead className="text-right">Flagged</TableHead>
            <TableHead className="text-right">Flag rate</TableHead>
            {s.labelled && (
              <>
                <TableHead className="text-right">TP</TableHead>
                <TableHead className="text-right">FP</TableHead>
                <TableHead className="text-right">FN</TableHead>
                <TableHead className="text-right">Precision</TableHead>
                <TableHead className="text-right">Recall</TableHead>
                <TableHead className="text-right">F1</TableHead>
              </>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {s.models.map((m: TraceModelRow) => (
            <TableRow key={m.model} className={cn(COMBINED.has(m.model) && "text-muted-foreground")}>
              <TableCell className={cn(!COMBINED.has(m.model) && "font-medium")}>{m.model}</TableCell>
              <TableCell className="text-right tabular-nums">{num(m.flagged)}</TableCell>
              <TableCell className="text-right tabular-nums">{pct(m.flag_rate)}</TableCell>
              {s.labelled && (
                <>
                  <TableCell className="text-right tabular-nums">{num(m.tp)}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(m.fp)}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(m.fn)}</TableCell>
                  <TableCell className="text-right tabular-nums">{metric(m.precision)}</TableCell>
                  <TableCell className="text-right tabular-nums">{metric(m.recall)}</TableCell>
                  <TableCell className="text-right tabular-nums">{metric(m.f1)}</TableCell>
                </>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  )
}

// Every window scored since the last reset, counted per source and per model (/api/trace)
export function ModelTrace({ trace }: { trace: Trace | null }) {
  const behind = trace?.waiting ? `${num(trace.waiting)} lines still waiting in the stream: the detector is catching up.` : null
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Model trace</CardTitle>
        <CardDescription>
          Every window scored since the last reset, per source and per model: how many each model flagged and, for the
          labelled replays (HDFS, BGL), how many of those were real anomalies. Press Reset (top right) before testing the next source.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {behind && <p className="text-sm text-warning">{behind}</p>}
        {trace == null ? (
          <NoData />
        ) : trace.sources.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No windows scored yet. Start a replay (python -m src.streaming.replay hdfs --limit 100000) or the live collector.
          </p>
        ) : (
          trace.sources.map((s) => <SourceTrace key={s.key} s={s} />)
        )}
      </CardContent>
    </Card>
  )
}
