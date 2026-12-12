"use client"

import { useEffect, useState } from "react"
import { getCurrencySymbol, formatMoney } from "@/lib/currency"
import axios from "axios"
import { HandCoins, Wallet2, Users, Receipt } from "lucide-react"
import { CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { GradientStatCard } from "@/components/ui/gradient-stat-card"
import { StatTile } from "@/components/ui/stat-tile"
import { hoverLift } from "@/lib/motion"
import { API_BASE } from "@/lib/api-base"

interface GroupsSummary {
  activeGroupCount: number
  totalOwedToMe: number
  totalIOwe: number
  recentSplits: { id: string; description: string; amount: number; groupName: string; currency: string; expenseDate: string }[]
  pendingSettlements: { groupId: string; groupName: string; currency: string; youOwe: boolean; otherDisplayName: string; amount: number }[]
}








export function SplitlyOverview() {
  const [summary, setSummary] = useState<GroupsSummary | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    const base = API_BASE
    axios
      .get(`${base}/api/v1/groups/summary`, { withCredentials: true })
      .then((res) => setSummary(res.data.data))
      .catch((err) => {
        console.error("Error loading Splitly summary:", err)
        setError(true)
      })
  }, [])

  // The totals add up every group, so a symbol only makes sense when all groups share one currency.
  const currencies = new Set((summary?.pendingSettlements ?? []).map((s) => s.currency))
  const totalSymbol = currencies.size === 1 ? getCurrencySymbol([...currencies][0]) : ""

  return (
    <div className="space-y-6">
      {}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <GradientStatCard
          label="You're owed"
          tone="splitly"
          icon={HandCoins}
          reveal
          value={error ? "—" : !summary ? "…" : undefined}
          countUp={summary && !error ? { value: summary.totalOwedToMe, format: (n) => formatMoney(n, totalSymbol) } : undefined}
        />
        <StatTile
          label="You owe"
          icon={Wallet2}
          tone="orange"
          value={error ? "—" : summary ? formatMoney(summary.totalIOwe, totalSymbol) : "…"}
          valueClassName="text-3xl"
        />
        <StatTile
          label="Active groups"
          icon={Users}
          tone="teal"
          value={error ? "—" : summary ? summary.activeGroupCount : "…"}
          valueClassName="text-3xl"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <GlassCard className={hoverLift}>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-teal-500/15 text-teal-600 flex items-center justify-center shrink-0">
                <HandCoins className="w-3.5 h-3.5" />
              </span>
              Pending settlements
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {!summary || summary.pendingSettlements.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nobody owes anybody anything right now.</p>
            ) : (
              summary.pendingSettlements.map((s, i) => (
                <div key={`${s.groupId}-${i}`} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate">
                    {s.youOwe ? `You owe ${s.otherDisplayName}` : `${s.otherDisplayName} owes you`} <span className="text-muted-foreground">· {s.groupName}</span>
                  </span>
                  <span className={`shrink-0 font-semibold tabular-nums ${s.youOwe ? "text-orange-600" : "text-teal-600"}`}>
                    {formatMoney(s.amount, getCurrencySymbol(s.currency), { exact: true })}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </GlassCard>

        <GlassCard className={hoverLift}>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-orange-500/15 text-orange-500 flex items-center justify-center shrink-0">
                <Receipt className="w-3.5 h-3.5" />
              </span>
              Recent splits
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {!summary || summary.recentSplits.length === 0 ? (
              <p className="text-sm text-muted-foreground">No splits logged yet.</p>
            ) : (
              summary.recentSplits.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate">
                    {s.description} <span className="text-muted-foreground">· {s.groupName}</span>
                  </span>
                  <span className="shrink-0 font-medium text-muted-foreground tabular-nums">
                    {formatMoney(s.amount, getCurrencySymbol(s.currency), { exact: true })}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </GlassCard>
      </div>
    </div>
  )
}
