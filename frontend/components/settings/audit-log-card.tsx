"use client"

import { useCallback, useEffect, useState } from "react"
import { History, LogIn, UserPlus, KeyRound, ShieldCheck, ShieldOff, Monitor, Download, Users, Bot, Trash2, Eraser } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { useAuth } from "@/contexts/auth-context"
import { fetchAuditLog, type AuditEvent } from "@/lib/audit-log-api"








const ACTION_LABELS: Record<string, string> = {
  "auth.register": "Account created",
  "auth.login": "Signed in",
  "auth.password_changed": "Changed password",
  "auth.2fa_enabled": "Enabled two-factor authentication",
  "auth.2fa_disabled": "Disabled two-factor authentication",
  "auth.sessions_revoked": "Logged out of all other sessions",
  "account.deleted": "Account deleted",
  "export.transactions": "Exported transactions",
  "household.member_role_changed": "Changed a household member's role",
  "ai.transaction_confirmed": "Logged a transaction via AI",
  "ai.history_cleared": "Cleared AI conversation history",
}

const ACTION_ICONS: Record<string, typeof History> = {
  "auth.register": UserPlus,
  "auth.login": LogIn,
  "auth.password_changed": KeyRound,
  "auth.2fa_enabled": ShieldCheck,
  "auth.2fa_disabled": ShieldOff,
  "auth.sessions_revoked": Monitor,
  "account.deleted": Trash2,
  "export.transactions": Download,
  "household.member_role_changed": Users,
  "ai.transaction_confirmed": Bot,
  "ai.history_cleared": Eraser,
}

function describe(event: AuditEvent): string {
  const label = ACTION_LABELS[event.action] || event.action
  if (event.action === "export.transactions" && event.metadata.format) return `${label} (${event.metadata.format})`
  if (event.action === "household.member_role_changed" && event.metadata.newRole) return `${label} to "${event.metadata.newRole}"`
  if (event.action === "ai.transaction_confirmed" && event.metadata.vendor) {
    return `${label} - ${event.metadata.amount} at ${event.metadata.vendor}`
  }
  if (event.action === "ai.history_cleared" && typeof event.metadata.count === "number") {
    return `${label} (${event.metadata.count} conversation${event.metadata.count === 1 ? "" : "s"})`
  }
  return label
}

const PAGE_SIZE = 20

export function AuditLogCard() {
  const { state: authState } = useAuth()
  const [events, setEvents] = useState<AuditEvent[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (nextPage: number) => {
    if (!authState.user) return
    setLoading(true)
    setError(null)
    try {
      const newEvents = await fetchAuditLog(authState.user.id, nextPage, PAGE_SIZE)
      setEvents((prev) => (nextPage === 1 ? newEvents : [...prev, ...newEvents]))
      setHasMore(newEvents.length === PAGE_SIZE)
      setPage(nextPage)
    } catch {
      setError("Could not load the audit log.")
    } finally {
      setLoading(false)
    }
  }, [authState.user])

  useEffect(() => {
    load(1)
  }, [load])

  return (
    <GlassCard>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-muted flex items-center justify-center shrink-0">
            <History className="w-3.5 h-3.5" />
          </span>
          Audit Log
        </CardTitle>
        <CardDescription>Security events recorded on this account, newest first</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && <p className="text-sm text-danger">{error}</p>}

        {!error && events.length === 0 && !loading && <p className="text-sm text-muted-foreground">No security events recorded yet.</p>}

        {events.map((event) => {
          const Icon = ACTION_ICONS[event.action] || History
          return (




            <div key={event.id} className="flex items-start gap-3 border-b pb-3 last:border-0 last:pb-0 -mx-2 px-2 rounded transition-colors hover:bg-accent">
              <div className="w-7 h-7 bg-muted flex items-center justify-center shrink-0 mt-0.5">
                <Icon className="w-3.5 h-3.5 text-muted-foreground" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">{describe(event)}</p>
                <p className="text-xs text-muted-foreground">{new Date(event.createdAt).toLocaleString()}</p>
              </div>
            </div>
          )
        })}

        {hasMore && (
          <Button variant="outline" size="sm" onClick={() => load(page + 1)} disabled={loading}>
            {loading ? "Loading..." : "Load more"}
          </Button>
        )}
      </CardContent>
    </GlassCard>
  )
}
