"use client"

import { TrendingUp, TrendingDown, Wallet, PiggyBank, HeartPulse } from "lucide-react"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { ChartContainer, ChartTooltip } from "@/components/ui/chart"
import { ChartEmpty } from "@/components/ui/chart-empty"
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis } from "recharts"
import { InsightsLoadingSkeleton, ChartLoadingSkeleton } from "./loading-skeleton"
import { StatTile } from "@/components/ui/stat-tile"
import type { PersonalReport } from "@/contexts/reports-context"
import type { AnalyticsData } from "@/lib/analytics-api"
import { useChartAnimation } from "@/hooks/use-chart-animation"
import { useInView } from "@/hooks/use-in-view"
import { hoverLift } from "@/lib/motion"
import { cn } from "@/lib/utils"

export function InsightsOverview({ report, error, analytics, analyticsError }: { report: PersonalReport | null; error?: string | null; analytics: AnalyticsData | null; analyticsError?: boolean }) {
  const chartAnimation = useChartAnimation()
  const { ref: chartCardRef, inView: chartCardInView } = useInView<HTMLDivElement>()
  if (error) {
    return <p className="text-sm text-destructive text-center py-8">{error}</p>
  }
  if (!report) {
    return <InsightsLoadingSkeleton tiles={5} />
  }

  const overBudgetCategories = report.budgetPerformance.byCategory.filter((b) => b.percentComplete >= 100)
  const isHealthy = report.cashFlow >= 0 && (report.savingsRate === null || report.savingsRate >= 10) && overBudgetCategories.length === 0
  const isNeedsAttention = report.cashFlow < 0 || overBudgetCategories.length > 0

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <StatTile label="Spending" value={`৳${report.spending.total.toLocaleString()}`} icon={TrendingDown} tone="negative" />
        <StatTile label="Income" value={`৳${report.income.toLocaleString()}`} icon={TrendingUp} tone="positive" />
        <StatTile label="Cash Flow" value={`৳${report.cashFlow.toLocaleString()}`} icon={Wallet} tone={report.cashFlow >= 0 ? "positive" : "negative"} />
        <StatTile label="Savings Rate" value={report.savingsRate === null ? "n/a" : `${report.savingsRate}%`} icon={PiggyBank} />
        <StatTile
          label="Financial Health"
          value={isHealthy ? "Healthy" : isNeedsAttention ? "Needs attention" : "Fair"}
          icon={HeartPulse}
          tone={isHealthy ? "positive" : isNeedsAttention ? "negative" : undefined}
        />
      </div>

      <GlassCard
        ref={chartCardRef}
        className={cn(
          hoverLift,
          "transition-[opacity,transform] duration-motion-slow ease-motion",
          !chartCardInView && "opacity-0 translate-y-2"
        )}
      >
        <CardHeader>
          <CardTitle className="text-base">Spending Trend</CardTitle>
          <CardDescription>Your spending pattern over the past 6 months</CardDescription>
        </CardHeader>
        <CardContent>
          {}
          {analyticsError ? (
            <p className="text-sm text-destructive text-center py-8">Couldn&apos;t load your spending trend. Please try again.</p>
          ) : !analytics ? (
            <ChartLoadingSkeleton />
          ) : analytics.monthly.some((m) => m.amount > 0) ? (
<ChartContainer config={{ amount: { label: "Amount", color: "hsl(var(--primary))" } }} className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.monthly} margin={{ top: 10, right: 10, left: 10, bottom: 10 }}>
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} className="text-muted-foreground" />
                  <YAxis tick={{ fontSize: 12 }} axisLine={false} tickLine={false} className="text-muted-foreground" />
                  <ChartTooltip
                    content={({ active, payload, label }) => {
                      if (active && payload && payload.length) {
                        return (
                          <div className="bg-background p-3 border rounded-lg shadow-lg">
                            <p className="font-medium">{label}</p>
                            <p className="text-sm text-primary">৳{payload[0].value?.toLocaleString()}</p>
                          </div>
                        )
                      }
                      return null
                    }}
                  />
                  <Line type="monotone" dataKey="amount" stroke="hsl(var(--primary))" strokeWidth={3} dot={{ fill: "hsl(var(--primary))", strokeWidth: 2, r: 4 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </ChartContainer>
          ) : (
            <ChartEmpty title="No spending trend yet">Your monthly spending will appear here once you add expenses.</ChartEmpty>
          )}
        </CardContent>
      </GlassCard>

      <GlassCard className={hoverLift}>
        <CardHeader>
          <CardTitle className="text-base">Budget Performance</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {report.budgetPerformance.byCategory.length === 0 ? (
            <p className="text-sm text-muted-foreground">No budgets set yet.</p>
          ) : (
            report.budgetPerformance.byCategory.map((b) => (
              <div key={b.category}>
                <div className="flex justify-between text-sm mb-1">
                  <span className="capitalize">{b.category}</span>
                  <span className="text-muted-foreground">
                    ৳{b.spent.toLocaleString()} / ৳{b.budget.toLocaleString()}
                  </span>
                </div>
                <div className="h-2 bg-muted overflow-hidden">
                  <div
                    className={`h-full ${b.percentComplete >= 100 ? "bg-danger" : b.percentComplete >= 80 ? "bg-warning" : "bg-success"}`}
                    style={{ width: `${Math.min(100, b.percentComplete)}%` }}
                  />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </GlassCard>
    </div>
  )
}
