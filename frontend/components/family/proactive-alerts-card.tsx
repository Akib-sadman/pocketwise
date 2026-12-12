"use client"

import { AlertTriangle, AlertOctagon, Info, RefreshCw, X, ShieldAlert } from "lucide-react"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Button } from "@/components/ui/button"
import { useHousehold, type HouseholdProactiveAlert } from "@/contexts/household-context"










const SEVERITY_ICON: Record<string, typeof AlertOctagon> = { critical: AlertOctagon, warning: AlertTriangle, info: Info }
const SEVERITY_COLOR: Record<string, string> = { critical: "text-red-500", warning: "text-orange-500", info: "text-blue-500" }

export function ProactiveAlertsCard() {
  const { state, runHouseholdProactiveCheck, dismissHouseholdProactiveAlert } = useHousehold()

  if (!state.currentHouseholdId) return null

  const handleRunCheck = () => runHouseholdProactiveCheck(state.currentHouseholdId!)
  const handleDismiss = (alert: HouseholdProactiveAlert) => dismissHouseholdProactiveAlert(state.currentHouseholdId!, alert.id)

  return (
    <GlassCard>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-danger/15 text-danger flex items-center justify-center shrink-0">
              <ShieldAlert className="w-3.5 h-3.5" />
            </span>
            Proactive Monitoring
          </CardTitle>
          <CardDescription>Open findings from the household&apos;s rule-based monitoring - shared budget risk, cash-flow shortage, unusual spending, contribution gaps, goal delay, bill collisions</CardDescription>
        </div>
        <Button variant="outline" size="icon" className="h-9 w-9" onClick={handleRunCheck} title="Check now">
          <RefreshCw className="w-4 h-4" />
        </Button>
      </CardHeader>
      <CardContent>
        {state.proactiveAlerts.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">No open findings - everything looks steady for the household.</p>
        ) : (
          <div className="space-y-3">
            {state.proactiveAlerts.map((alert) => {
              const Icon = SEVERITY_ICON[alert.severity] || Info
              const color = SEVERITY_COLOR[alert.severity] || "text-blue-500"
              return (
                <div key={alert.id} className="flex items-start gap-3 p-3 bg-muted rounded-lg">
                  <div className="w-8 h-8 bg-background flex items-center justify-center shrink-0">
                    <Icon className={`w-4 h-4 ${color}`} />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="text-sm font-medium">{alert.title}</p>
                    <p className="text-sm text-muted-foreground">{alert.summary}</p>
                    {alert.aiExplanation && (
                      <p className="text-sm whitespace-pre-line bg-background rounded-md p-3 mt-2">{alert.aiExplanation}</p>
                    )}
                  </div>
                  <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => handleDismiss(alert)} title="Dismiss">
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </GlassCard>
  )
}
