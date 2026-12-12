"use client"

import { useState, useEffect, useCallback } from "react"
import { TrendingUp, AlertCircle, Lightbulb, Zap, Loader2 } from "lucide-react"
import { CardContent } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { ResponsiveContainer, LineChart, Line, BarChart, Bar } from "recharts"
import axios from "axios"
import { useChartAnimation } from "@/hooks/use-chart-animation"
import { ProactiveAlertsSection } from "./proactive-alerts-section"
import { hoverLift } from "@/lib/motion"
import { API_BASE } from "@/lib/api-base"





















const fetchInsightsData = async () => {
  const base = API_BASE
  const response = await axios.get(`${base}/api/v1/insights`, { withCredentials: true })
  return response.data.data
}

const insightTypes = [
  { value: "all", label: "All Insights" },
  { value: "pattern", label: "Spending Patterns" },
  { value: "alert", label: "Alerts & Warnings" },
  { value: "suggestion", label: "Suggestions" },
]

type Insight = {
  id: number
  type: string
  period: string
  message: string
  chartType?: string
  chartData?: any[]
  iconColor?: string
}

export function AlertsTab() {
  const chartAnimation = useChartAnimation()
  const [selectedType, setSelectedType] = useState("all")
  const [insightsData, setInsightsData] = useState<Insight[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const loadInsights = useCallback(async () => {
    setIsLoading(true)
    setLoadError(null)
    try {
      const data = await fetchInsightsData()
      setInsightsData(data)
    } catch (err) {
      console.error("Error fetching insights data:", err)
      setLoadError("Couldn't load your insights. Please try again.")
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    loadInsights()
  }, [loadInsights])

  const getInsightTypeIcon = (type: string) => {
    switch (type) {
      case "pattern":
        return TrendingUp
      case "alert":
        return AlertCircle
      case "suggestion":
        return Lightbulb
      default:
        return Zap
    }
  }

  const renderMiniChart = (insight: Insight) => {
    if (!insight.chartData) return null







    const iconColor = insight.iconColor || "text-blue-500"

    if (insight.chartType === "line") {
      return (
        <div className="h-16 w-full mt-3">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={insight.chartData}>
              <Line type="monotone" dataKey="amount" stroke={iconColor.includes("orange") ? "#f97316" : "hsl(var(--primary))"} strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )
    }

    if (insight.chartType === "bar") {
      return (
        <div className="h-16 w-full mt-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={insight.chartData}>
              <Bar dataKey="amount" fill={iconColor.includes("red") ? "#ef4444" : "#3b82f6"} radius={[2, 2, 0, 0]} isAnimationActive={chartAnimation} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )
    }

    return null
  }

  const filteredInsights = selectedType === "all" ? insightsData : insightsData.filter((insight) => insight.type === selectedType)

  return (
    <Tabs defaultValue="insights">
      <TabsList>
        <TabsTrigger value="insights">Insights</TabsTrigger>
        <TabsTrigger value="proactive">Proactive Alerts</TabsTrigger>
      </TabsList>

      <TabsContent value="insights" className="space-y-6 mt-6">
        <div className="flex justify-end">
          <Select value={selectedType} onValueChange={setSelectedType}>
            <SelectTrigger className="w-full sm:w-[180px]" aria-label="Filter by insight type">
              <SelectValue placeholder="Insight Type" />
            </SelectTrigger>
            <SelectContent>
              {insightTypes.map((type) => (
                <SelectItem key={type.value} value={type.value}>
                  {type.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-12 justify-center">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading insights...
          </div>
        ) : loadError ? (
          <GlassCard>
            <CardContent className="p-12 text-center space-y-4">
              <AlertCircle className="w-10 h-10 text-destructive mx-auto" />
              <p className="text-muted-foreground text-sm">{loadError}</p>
              <Button onClick={() => loadInsights()} variant="outline">
                Try Again
              </Button>
            </CardContent>
          </GlassCard>
        ) : filteredInsights.length === 0 ? (
          <GlassCard>
            <CardContent className="p-12 text-center text-muted-foreground">
              No insights match these filters yet. Check back after you&apos;ve logged more transactions.
            </CardContent>
          </GlassCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredInsights.map((insight) => {
              const Icon = getInsightTypeIcon(insight.type)
              return (
                <GlassCard key={insight.id} className={hoverLift}>
                  <CardContent className="p-5">
                    <div className="flex items-start gap-3">
                      <div className={`w-10 h-10 rounded-lg bg-muted flex items-center justify-center flex-shrink-0 ${insight.iconColor || "text-blue-500"}`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <Badge variant="secondary" className="capitalize">{insight.type}</Badge>
                        <p className="text-sm font-medium">{insight.message}</p>
                        {renderMiniChart(insight)}
                      </div>
                    </div>
                  </CardContent>
                </GlassCard>
              )
            })}
          </div>
        )}
      </TabsContent>

      <TabsContent value="proactive" className="mt-6">
        <ProactiveAlertsSection />
      </TabsContent>
    </Tabs>
  )
}
