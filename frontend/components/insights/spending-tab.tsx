"use client"

import { InsightsLoadingSkeleton } from "./loading-skeleton"
import { useState } from "react"
import { TrendingUp, TrendingDown, DollarSign, PieChart, BarChart3, Store } from "lucide-react"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ChartContainer, ChartTooltip } from "@/components/ui/chart"
import { ChartEmpty } from "@/components/ui/chart-empty"
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, BarChart, Bar, Legend } from "recharts"
import { getCategory } from "@/lib/categories"
import type { AnalyticsData } from "@/lib/analytics-api"
import { useChartAnimation } from "@/hooks/use-chart-animation"
import { useInView } from "@/hooks/use-in-view"
import { GradientStatCard } from "@/components/ui/gradient-stat-card"
import { hoverLift } from "@/lib/motion"
import { cn } from "@/lib/utils"



















export function InsightsSpending({ analytics, error }: { analytics: AnalyticsData | null; error: boolean }) {
  const chartAnimation = useChartAnimation()
  const [timeRange, setTimeRange] = useState<"week" | "month">("month")
  const [selectedCategory, setSelectedCategory] = useState("all")


  const { ref: trendCardRef, inView: trendCardInView } = useInView<HTMLDivElement>()
  const { ref: comparisonCardRef, inView: comparisonCardInView } = useInView<HTMLDivElement>()

  if (error) {
    return <p className="text-sm text-destructive text-center py-8">Couldn&apos;t load spending analytics.</p>
  }
  if (!analytics) {
    return <InsightsLoadingSkeleton chartHeight={260} />
  }

  const byCategory = selectedCategory === "all" ? analytics.byCategory : analytics.byCategory.filter((c) => c.name === selectedCategory)
  const comparison = selectedCategory === "all" ? analytics.comparison : analytics.comparison.filter((c) => c.category === selectedCategory)

  const totalSpent = byCategory.reduce((sum, item) => sum + item.value, 0)
  const highestCategory = byCategory.length > 0 ? byCategory.reduce((max, item) => (item.value > max.value ? item : max)) : null
  const lowestCategory = byCategory.length > 0 ? byCategory.reduce((min, item) => (item.value < min.value ? item : min)) : null
  const averageMonthly = analytics.monthly.reduce((sum, item) => sum + item.amount, 0) / analytics.monthly.length

  const trendingData = timeRange === "week" ? analytics.weekly : analytics.monthly

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Select value={selectedCategory} onValueChange={setSelectedCategory}>
          <SelectTrigger className="w-full sm:w-[180px]" aria-label="Filter by category">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {analytics.byCategory.map((c) => (
              <SelectItem key={c.name} value={c.name}>
                {getCategory(c.name)?.label || c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <GradientStatCard
          label="Total Spent (30d)"
          tone="blue"
          icon={DollarSign}
          reveal
          countUp={{ value: totalSpent, format: (n) => "৳" + Math.round(n).toLocaleString() }}
        />
        <GradientStatCard
          label="Highest Category"
          tone="orange"
          icon={TrendingUp}
          reveal
          value={highestCategory ? getCategory(highestCategory.name)?.label || highestCategory.name : "—"}
          subtitle={highestCategory ? `৳${highestCategory.value.toLocaleString()}` : "No spending yet"}
        />
        <GradientStatCard
          label="Lowest Category"
          tone="teal"
          icon={TrendingDown}
          reveal
          value={lowestCategory ? getCategory(lowestCategory.name)?.label || lowestCategory.name : "—"}
          subtitle={lowestCategory ? `৳${lowestCategory.value.toLocaleString()}` : "No spending yet"}
        />
        <GradientStatCard
          label="Average Monthly"
          tone="pink"
          icon={PieChart}
          reveal
          countUp={{ value: averageMonthly, format: (n) => "৳" + Math.round(n).toLocaleString() }}
          subtitle="Based on 6 months data"
        />
      </div>

      <GlassCard
        ref={trendCardRef}
        className={cn(hoverLift, "transition-[opacity,transform] duration-motion-slow ease-motion", !trendCardInView && "opacity-0 translate-y-2")}
      >
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-3.5 h-3.5" />
                </span>
                Spending Trend
              </CardTitle>
              <CardDescription>Your spending pattern over {timeRange === "week" ? "the past 4 weeks" : "the past 6 months"}</CardDescription>
            </div>
            <Select value={timeRange} onValueChange={(v) => setTimeRange(v as "week" | "month")}>
              <SelectTrigger className="w-[140px]" aria-label="Select time range">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="week">Weekly</SelectItem>
                <SelectItem value="month">Monthly</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {trendingData.some((d: { amount: number }) => d.amount > 0) ? (
<ChartContainer config={{ amount: { label: "Amount", color: "hsl(var(--primary))" } }} className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendingData} margin={{ top: 20, right: 20, left: 20, bottom: 20 }}>
                <XAxis dataKey={timeRange === "week" ? "week" : "month"} tick={{ fontSize: 12 }} axisLine={false} tickLine={false} className="text-muted-foreground" />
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
                <Line type="monotone" dataKey="amount" stroke="hsl(var(--primary))" strokeWidth={3} dot={{ fill: "hsl(var(--primary))", strokeWidth: 2, r: 4 }} activeDot={{ r: 6, stroke: "hsl(var(--primary))", strokeWidth: 2 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </ChartContainer>
        ) : (
          <ChartEmpty title="No spending trend yet">Add a few expenses to see how your spending moves over time.</ChartEmpty>
        )}
        </CardContent>
      </GlassCard>

      <GlassCard
        ref={comparisonCardRef}
        className={cn(hoverLift, "transition-[opacity,transform] duration-motion-slow ease-motion", !comparisonCardInView && "opacity-0 translate-y-2")}
      >
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <BarChart3 className="w-3.5 h-3.5" />
            </span>
            Category Comparison
          </CardTitle>
          <CardDescription>Current month vs previous month spending by category</CardDescription>
        </CardHeader>
        <CardContent>
          {comparison.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No spending recorded yet.</p>
          ) : (
            <ChartContainer config={{ current: { label: "Current Month", color: "hsl(var(--primary))" }, previous: { label: "Previous Month", color: "#E5E7EB" } }} className="h-[400px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparison} margin={{ top: 20, right: 20, left: 20, bottom: 20 }}>
                  <XAxis dataKey="category" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} className="text-muted-foreground" tickFormatter={(v) => getCategory(v)?.label || v} />
                  <YAxis tick={{ fontSize: 12 }} axisLine={false} tickLine={false} className="text-muted-foreground" />
                  <ChartTooltip
                    content={({ active, payload, label }) => {
                      if (active && payload && payload.length) {
                        return (
                          <div className="bg-background p-3 border rounded-lg shadow-lg">
                            <p className="font-medium">{getCategory(String(label))?.label || label}</p>
                            <p className="text-sm text-primary">Current: ৳{payload[0].value?.toLocaleString()}</p>
                            <p className="text-sm text-muted-foreground">Previous: ৳{payload[1]?.value?.toLocaleString() ?? 0}</p>
                          </div>
                        )
                      }
                      return null
                    }}
                  />
                  <Legend />
                  <Bar dataKey="current" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} name="Current Month" isAnimationActive={chartAnimation} />
                  <Bar dataKey="previous" fill="#E5E7EB" radius={[4, 4, 0, 0]} name="Previous Month" isAnimationActive={chartAnimation} />
                </BarChart>
              </ResponsiveContainer>
            </ChartContainer>
          )}
        </CardContent>
      </GlassCard>

      {}
      <GlassCard className={hoverLift}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-orange-500/15 text-orange-500 flex items-center justify-center shrink-0">
              <Store className="w-3.5 h-3.5" />
            </span>
            Top Merchants
          </CardTitle>
          <CardDescription>Where your spending went over the past 30 days</CardDescription>
        </CardHeader>
        <CardContent>
          {analytics.byMerchant.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No spending recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {analytics.byMerchant.map((m, i) => (
                <div key={m.name} className="flex items-center justify-between gap-2 text-sm p-2 bg-muted rounded">
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 bg-background flex items-center justify-center text-xs font-medium text-muted-foreground shrink-0">
                      {i + 1}
                    </span>
                    <span className="truncate">{m.name}</span>
                  </span>
                  <span className="font-semibold shrink-0 tabular-nums">৳{m.value.toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </GlassCard>
    </div>
  )
}
