"use client"

import { InsightsLoadingSkeleton } from "./loading-skeleton"
import { AlertTriangle, Target, Receipt, BarChart3, Wallet } from "lucide-react"
import { CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Badge } from "@/components/ui/badge"
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts"
import type { PersonalForecast } from "@/contexts/reports-context"
import { useChartAnimation } from "@/hooks/use-chart-animation"
import { useInView } from "@/hooks/use-in-view"
import { hoverLift } from "@/lib/motion"
import { cn } from "@/lib/utils"









export function InsightsCashFlow({ forecast, error }: { forecast: PersonalForecast | null; error?: string | null }) {
  const chartAnimation = useChartAnimation()


  const { ref: historicalCardRef, inView: historicalCardInView } = useInView<HTMLDivElement>()
  const { ref: projectedCardRef, inView: projectedCardInView } = useInView<HTMLDivElement>()



  if (error) {
    return <p className="text-sm text-destructive text-center py-8">{error}</p>
  }
  if (!forecast) {
    return <InsightsLoadingSkeleton chartHeight={260} />
  }

  const chartData = forecast.cashFlowForecast.months.map((m) => ({ name: `+${m.monthsAhead}mo`, value: m.projectedBalance }))

  return (
    <div className="space-y-6">
      <p className="text-xs text-muted-foreground">
        Everything below is decision support based on your own data, not professional financial, tax, or investment advice - consider talking to a licensed advisor for decisions with real consequences.
      </p>

      <GlassCard
        ref={historicalCardRef}
        className={cn(hoverLift, "transition-[opacity,transform] duration-motion-slow ease-motion", !historicalCardInView && "opacity-0 translate-y-2")}
      >
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0">
              <BarChart3 className="w-3.5 h-3.5" />
            </span>
            Historical Cash Flow
          </CardTitle>
          <CardDescription>Actual income minus expenses, the past {forecast.historicalCashFlow.length} months</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={forecast.historicalCashFlow}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Bar dataKey="cashFlow" radius={[4, 4, 0, 0]} isAnimationActive={chartAnimation}>
                  {forecast.historicalCashFlow.map((m, i) => (
                    <Cell key={i} fill={m.cashFlow >= 0 ? "hsl(var(--success))" : "hsl(var(--danger))"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </GlassCard>

      <GlassCard
        ref={projectedCardRef}
        className={cn(hoverLift, "transition-[opacity,transform] duration-motion-slow ease-motion", !projectedCardInView && "opacity-0 translate-y-2")}
      >
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <Wallet className="w-3.5 h-3.5" />
            </span>
            Projected Available Balance
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="name" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Line type="monotone" dataKey="value" stroke="#3b82f6" strokeWidth={2} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Based on your trailing {forecast.spendingForecast.trailingMonths}-month average - not a guarantee, just where things are headed if nothing changes.
          </p>
        </CardContent>
      </GlassCard>

      <GlassCard className={hoverLift}>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-warning/15 text-warning flex items-center justify-center shrink-0">
              <Receipt className="w-3.5 h-3.5" />
            </span>
            Upcoming Bills
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {forecast.upcomingBills.length === 0 ? (
            <p className="text-sm text-muted-foreground">No unpaid bills right now.</p>
          ) : (
            forecast.upcomingBills.map((b) => (
              <div key={b.id} className="flex items-center justify-between text-sm p-2 bg-muted rounded">
                <span>{b.name}</span>
                <span className="flex items-center gap-2">
                  {b.isOverdue && <Badge variant="destructive">Overdue</Badge>}
                  {!b.isOverdue && b.isDueSoon && <Badge variant="secondary">Due soon</Badge>}
                  <span className="text-muted-foreground">{b.dueDate}</span>
                  <span className="font-medium">৳{b.amount.toLocaleString()}</span>
                </span>
              </div>
            ))
          )}
        </CardContent>
      </GlassCard>

      {forecast.budgetOverrunRisk.length > 0 && (
        <GlassCard className={hoverLift}>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-warning/15 text-warning flex items-center justify-center shrink-0">
                <AlertTriangle className="w-3.5 h-3.5" />
              </span>
              Categories Paced to Exceed Budget
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {forecast.budgetOverrunRisk.map((r) => (
              <div key={r.subjectId} className="text-sm p-3 rounded-md bg-muted">
                <Badge variant="secondary" className="mb-1">
                  {r.severity}
                </Badge>
                <p>{r.summary}</p>
              </div>
            ))}
          </CardContent>
        </GlassCard>
      )}

      <GlassCard className={hoverLift}>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-teal-500/15 text-teal-600 flex items-center justify-center shrink-0">
              <Target className="w-3.5 h-3.5" />
            </span>
            Goal Forecasts
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {forecast.goalForecasts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No active goals to forecast.</p>
          ) : (
            forecast.goalForecasts.map((g) => (
              <div key={g.goalId} className="flex items-center justify-between text-sm">
                <span>{g.name}</span>
                <span className="text-muted-foreground">{g.projectedDate ? `On track for ${g.projectedDate}` : "Not on track at current pace"}</span>
              </div>
            ))
          )}
        </CardContent>
      </GlassCard>
    </div>
  )
}
