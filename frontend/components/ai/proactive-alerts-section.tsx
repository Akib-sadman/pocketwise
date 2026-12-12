"use client"

import { useEffect, useState, useCallback } from "react"
import { AlertTriangle, AlertOctagon, Info, RefreshCw, X } from "lucide-react"
import { CardContent } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import axios from "axios"
import { hoverLift } from "@/lib/motion"
import { API_BASE } from "@/lib/api-base"













const SEVERITY_ICON: Record<string, typeof AlertOctagon> = { critical: AlertOctagon, warning: AlertTriangle, info: Info }
const SEVERITY_COLOR: Record<string, string> = { critical: "text-red-500", warning: "text-orange-500", info: "text-blue-500" }

const statusOptions = [
  { value: "open", label: "Open" },
  { value: "dismissed", label: "Dismissed" },
  { value: "resolved", label: "Resolved" },
  { value: "all", label: "All" },
]

export type ProactiveAlert = {
  id: string
  type: string
  severity: "critical" | "warning" | "info"
  subjectId: string
  title: string
  summary: string
  aiExplanation?: string
  status: "open" | "dismissed" | "resolved"
  createdAt: string
  resolvedAt?: string
}

export function ProactiveAlertsSection() {
  const base = (API_BASE) + "/api/v1/proactive-alerts"
  const [status, setStatus] = useState("open")
  const [alerts, setAlerts] = useState<ProactiveAlert[]>([])
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await axios.get(base, { withCredentials: true, params: status === "all" ? undefined : { status } })
      setAlerts(res.data.data)
    } catch {
      setError("Could not load proactive alerts.")
    } finally {
      setLoading(false)
    }
  }, [base, status])

  useEffect(() => {
    load()
  }, [load])

  const handleRunCheck = async () => {
    setRunning(true)
    try {
      await axios.post(`${base}/run`, {}, { withCredentials: true })
      await load()
    } finally {
      setRunning(false)
    }
  }

  const handleDismiss = async (id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id))
    try {
      await axios.post(`${base}/${id}/dismiss`, {}, { withCredentials: true })
    } catch {
      load()
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Real findings from the same rule-based monitoring that powers your notifications - budget risk, cash-flow shortage, unusual or duplicate transactions, subscription price increases, savings/goal/debt pace.
        </p>
        <div className="flex items-center gap-2 shrink-0">
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-[130px]" aria-label="Filter by alert status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {statusOptions.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={handleRunCheck} disabled={running}>
            <RefreshCw className={`w-4 h-4 mr-2 ${running ? "animate-spin" : ""}`} />
            {running ? "Checking..." : "Check now"}
          </Button>
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {!loading && !error && alerts.length === 0 && (
        <GlassCard>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            {status === "open" ? "No open alerts - everything looks steady." : "Nothing here yet."}
          </CardContent>
        </GlassCard>
      )}

      <div className="space-y-3">
        {alerts.map((alert) => {
          const Icon = SEVERITY_ICON[alert.severity] || Info
          const color = SEVERITY_COLOR[alert.severity] || "text-blue-500"
          return (
            <GlassCard key={alert.id} className={hoverLift}>
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 bg-muted flex items-center justify-center shrink-0">
                    <Icon className={`w-4 h-4 ${color}`} />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">{alert.title}</p>
                      <span className="text-xs text-muted-foreground shrink-0">{new Date(alert.createdAt).toLocaleDateString()}</span>
                    </div>
                    <p className="text-sm text-muted-foreground">{alert.summary}</p>
                    {alert.aiExplanation && (
                      <p className="text-sm whitespace-pre-line bg-muted rounded-md p-3 mt-2">{alert.aiExplanation}</p>
                    )}
                  </div>
                  {alert.status === "open" && (
                    <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => handleDismiss(alert.id)} title="Dismiss">
                      <X className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </GlassCard>
          )
        })}
      </div>
    </div>
  )
}
