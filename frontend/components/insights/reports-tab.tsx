"use client"

import { useState } from "react"
import { TrendingUp, TrendingDown, PiggyBank, Wallet, Sparkles } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts"
import { StatTile } from "@/components/ui/stat-tile"
import { FamilyReportsSection } from "./family-reports-section"
import { useReports, type WhatIfScenarioInput, type WhatIfResult } from "@/contexts/reports-context"
import { useChartAnimation } from "@/hooks/use-chart-animation"
import { useInView } from "@/hooks/use-in-view"
import { hoverLift } from "@/lib/motion"
import { cn } from "@/lib/utils"

export function InsightsReports() {
  const chartAnimation = useChartAnimation()
  const { ref: whatIfChartRef, inView: whatIfChartInView } = useInView<HTMLDivElement>()
  const { state, runWhatIf } = useReports()
  const [sub, setSub] = useState("thismonth")

  const [scenario, setScenario] = useState<WhatIfScenarioInput>({})
  const [whatIfResult, setWhatIfResult] = useState<WhatIfResult | null>(null)
  const [whatIfError, setWhatIfError] = useState<string | null>(null)
  const [runningWhatIf, setRunningWhatIf] = useState(false)

  const handleWhatIfChange = (field: keyof WhatIfScenarioInput, value: string) => {
    setScenario((prev) => ({ ...prev, [field]: value === "" ? undefined : Number(value) }))
  }

  const handleRunWhatIf = async () => {
    setWhatIfError(null)
    setWhatIfResult(null)
    setRunningWhatIf(true)
    const result = await runWhatIf(scenario)
    setRunningWhatIf(false)
    if (!result.success) return setWhatIfError(result.error || "Could not run that scenario.")
    setWhatIfResult(result.data || null)
  }

  const report = state.report

  const whatIfChartData = whatIfResult
    ? whatIfResult.baseline.months.map((m, i) => ({
        name: `+${m.monthsAhead}mo`,
        baseline: m.projectedBalance,
        scenario: whatIfResult.scenario.months[i]?.projectedBalance,
      }))
    : []

  return (
    <Tabs value={sub} onValueChange={setSub}>
      <TabsList>
        <TabsTrigger value="thismonth">This Month</TabsTrigger>
        <TabsTrigger value="whatif">What-If</TabsTrigger>
        <TabsTrigger value="family">Family</TabsTrigger>
      </TabsList>

      <TabsContent value="thismonth" className="space-y-6 mt-6">
        {report && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
              <StatTile label="Spending" value={`৳${report.spending.total.toLocaleString()}`} icon={TrendingDown} tone="negative" />
              <StatTile label="Income" value={`৳${report.income.toLocaleString()}`} icon={TrendingUp} tone="positive" />
              <StatTile label="Cash Flow" value={`৳${report.cashFlow.toLocaleString()}`} icon={Wallet} tone={report.cashFlow >= 0 ? "positive" : "negative"} />
              <StatTile label="Savings Rate" value={report.savingsRate === null ? "n/a" : `${report.savingsRate}%`} icon={PiggyBank} />
              <StatTile label="Net Worth" value={`৳${report.netWorth.total.toLocaleString()}`} icon={Wallet} tone={report.netWorth.total >= 0 ? "positive" : "negative"} />
            </div>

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
          </>
        )}
      </TabsContent>

      <TabsContent value="whatif" className="space-y-6 mt-6">
        <p className="text-xs text-muted-foreground">
          A what-if scenario is decision support based on your own data, not professional financial, tax, or investment advice - consider talking to a licensed advisor for decisions with real consequences.
        </p>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Try a Scenario</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>One-time expense (e.g. buy a laptop)</Label>
                <Input type="number" placeholder="0" onChange={(e) => handleWhatIfChange("oneTimeExpense", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Monthly income change %</Label>
                <Input type="number" placeholder="e.g. 10" onChange={(e) => handleWhatIfChange("monthlyIncomeChangePct", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Monthly expense change %</Label>
                <Input type="number" placeholder="e.g. 15" onChange={(e) => handleWhatIfChange("monthlyExpenseChangePct", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>New monthly savings commitment</Label>
                <Input type="number" placeholder="0" onChange={(e) => handleWhatIfChange("newMonthlyContribution", e.target.value)} />
              </div>
            </div>
            <Button onClick={handleRunWhatIf} disabled={runningWhatIf}>
              <Sparkles className="w-4 h-4 mr-2" />
              {runningWhatIf ? "Calculating..." : "Run scenario"}
            </Button>
            {whatIfError && (
              <Alert variant="destructive">
                <AlertDescription>{whatIfError}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        {whatIfResult && (
          <GlassCard
            ref={whatIfChartRef}
            className={cn(
              hoverLift,
              "transition-[opacity,transform] duration-motion-slow ease-motion",
              !whatIfChartInView && "opacity-0 translate-y-2"
            )}
          >
            <CardHeader>
              <CardTitle className="text-base">Baseline vs. Scenario</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={whatIfChartData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="name" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip />
                    <Line type="monotone" dataKey="baseline" stroke="#94a3b8" strokeWidth={2} name="Baseline" isAnimationActive={false} />
                    <Line type="monotone" dataKey="scenario" stroke="hsl(var(--primary))" strokeWidth={2} name="Scenario" isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {whatIfResult.aiExplanation && <p className="text-sm whitespace-pre-line bg-muted rounded-md p-3">{whatIfResult.aiExplanation}</p>}
            </CardContent>
          </GlassCard>
        )}
      </TabsContent>

      <TabsContent value="family" className="space-y-6 mt-6">
        <FamilyReportsSection />
      </TabsContent>
    </Tabs>
  )
}
