"use client"

import { useEffect, useState } from "react"
import { CheckCircle2 } from "lucide-react"
import { CardContent } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useAuth } from "@/contexts/auth-context"
import { fetchAiAuditLog, type AiAuditEvent } from "@/lib/ai-audit-api"
import { getCurrencySymbol, formatMoney } from "@/lib/currency"
import { hoverLift } from "@/lib/motion"






export function AuditTrailTab() {
  const { state: authState } = useAuth()
  const [events, setEvents] = useState<AiAuditEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!authState.user) return
    fetchAiAuditLog(authState.user.id)
      .then(setEvents)
      .catch(() => setError("Could not load the AI audit trail."))
      .finally(() => setLoading(false))
  }, [authState.user])

  if (loading) return <p className="text-sm text-muted-foreground">Loading...</p>

  if (error) {
    return (
      <Alert className="border-red-500/30 bg-red-500/10">
        <AlertDescription className="text-red-700 dark:text-red-300">{error}</AlertDescription>
      </Alert>
    )
  }

  if (events.length === 0) {
    return (
      <GlassCard>
        <CardContent className="p-12 text-center text-muted-foreground">
          No AI-confirmed actions yet. Once you confirm a transaction the assistant proposes in Ask AI, it shows up here.
        </CardContent>
      </GlassCard>
    )
  }

  const currency = getCurrencySymbol(authState.user?.preferences?.currency)

  return (
    <div className="space-y-3">
      {events.map((event) => (
        <GlassCard key={event.id} className={hoverLift}>
          <CardContent className="p-4 flex items-start gap-3">
            <div className="w-8 h-8 bg-success/15 text-success flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0 space-y-0.5">
              <p className="text-sm font-medium">
                Logged {formatMoney(Number(event.metadata.amount), currency, { exact: true, showPlus: event.metadata.type === "income" })} - {event.metadata.vendor} ({event.metadata.category})
              </p>
              <p className="text-xs text-muted-foreground">
                Confirmed via Ask AI - {new Date(event.createdAt).toLocaleString()}
              </p>
            </div>
          </CardContent>
        </GlassCard>
      ))}
    </div>
  )
}
