"use client"

import { AgreementBadge } from "@/components/agreement-badge"
import { StatusBadge } from "@/components/status-badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Alert } from "@/lib/types"
import { cn } from "@/lib/utils"

interface AlertsTableProps {
  title: string
  alerts: Alert[]
  showStatus?: boolean
  onSelect?: (alert: Alert) => void
}

export function AlertsTable({ title, alerts, showStatus = false, onSelect }: AlertsTableProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Time</TableHead>
              <TableHead>Service</TableHead>
              <TableHead>Model</TableHead>
              <TableHead>Severity</TableHead>
              {showStatus && <TableHead>Status</TableHead>}
              <TableHead>Reason</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {alerts.map((alert) => (
              <TableRow
                key={alert.id}
                className={cn(onSelect && "cursor-pointer")}
                // rows act as buttons when they open details
                {...(onSelect && {
                  tabIndex: 0,
                  role: "button",
                  onClick: () => onSelect(alert),
                  onKeyDown: (e: React.KeyboardEvent) => (e.key === "Enter" || e.key === " ") && onSelect(alert),
                })}
              >
                <TableCell className="font-mono text-xs tabular-nums">{alert.time}</TableCell>
                <TableCell className="font-mono text-xs">{alert.source}</TableCell>
                <TableCell>
                  <div className="flex flex-col items-start gap-1">
                    {alert.model}
                    <AgreementBadge alert={alert} />
                  </div>
                </TableCell>
                <TableCell>
                  <StatusBadge tone={alert.severity} label={alert.level ?? alert.severity} />
                </TableCell>
                {showStatus && (
                  <TableCell>
                    <StatusBadge tone={alert.status === "open" ? "neutral" : "healthy"} label={alert.status} />
                  </TableCell>
                )}
                <TableCell className="min-w-64 whitespace-normal text-muted-foreground">
                  {/* the service's plain-language summary when there is one; full text in the alert sheet */}
                  <span className="line-clamp-2" title={alert.summary ?? alert.reason}>
                    {alert.summary ?? alert.reason}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
