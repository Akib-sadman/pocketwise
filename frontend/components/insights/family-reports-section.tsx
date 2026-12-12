"use client"

import { useEffect, useState } from "react"
import { AlertTriangle, Lightbulb, Sparkles, FileBarChart, TrendingUp, Wallet } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts"
import { useHousehold, type HouseholdWhatIfScenarioInput, type HouseholdWhatIfResult } from "@/contexts/household-context"
import { getCategory } from "@/lib/categories"
import { getCurrencySymbol } from "@/lib/currency"
import { useAuth } from "@/contexts/auth-context"
import { useChartAnimation } from "@/hooks/use-chart-animation"
import { currentMonth } from "@/lib/dates"

function insightIcon(type: string, colorClass: string) {
  const Icon = type === "alert" ? AlertTriangle : type === "suggestion" ? Lightbulb : Sparkles
  return <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${colorClass}`} />
}

export function FamilyReportsSection() {
  const chartAnimation = useChartAnimation()
  const { state: authState } = useAuth()
  const { state, selectHousehold, refreshReport, refreshInsights, refreshForecast, runHouseholdWhatIf } = useHousehold()
  const currencySymbol = getCurrencySymbol(authState.user?.preferences?.currency)
  const [reportMonth] = useState(() => currentMonth())

  const [scenario, setScenario] = useState<HouseholdWhatIfScenarioInput>({})
  const [whatIfResult, setWhatIfResult] = useState<HouseholdWhatIfResult | null>(null)
  const [whatIfError, setWhatIfError] = useState<string | null>(null)
  const [runningWhatIf, setRunningWhatIf] = useState(false)

  const handleWhatIfChange = (field: keyof HouseholdWhatIfScenarioInput, value: string) => {
    setScenario((prev) => ({ ...prev, [field]: value === "" ? undefined : Number(value) }))
  }

  const handleRunWhatIf = async () => {
    if (!state.currentHouseholdId) return
    setWhatIfError(null)
    setWhatIfResult(null)
    setRunningWhatIf(true)
    const result = await runHouseholdWhatIf(state.currentHouseholdId, scenario)
    setRunningWhatIf(false)
    if (!result.success) return setWhatIfError(result.error || "Could not run that scenario.")
    setWhatIfResult(result.data || null)
  }

  const whatIfChartData = whatIfResult
    ? whatIfResult.baseline.months.map((m, i) => ({
        name: `+${m.monthsAhead}mo`,
        baseline: m.projectedBalance,
        scenario: whatIfResult.scenario.months[i]?.projectedBalance,
      }))
    : []

  const currentHousehold = state.households.find((h) => h.id === state.currentHouseholdId) || null

  useEffect(() => {
    if (!state.currentHouseholdId && state.households.length > 0) {
      selectHousehold(state.households[0].id)
    }
  }, [state.households, state.currentHouseholdId, selectHousehold])

  useEffect(() => {
    if (!state.currentHouseholdId) return
    refreshReport(state.currentHouseholdId, `${reportMonth}-01`).catch(() => {})
    refreshInsights(state.currentHouseholdId, `${reportMonth}-01`).catch(() => {})
    refreshForecast(state.currentHouseholdId).catch(() => {})
    setScenario({})
    setWhatIfResult(null)
    setWhatIfError(null)
  }, [state.currentHouseholdId, refreshReport, refreshInsights, refreshForecast, reportMonth])

  if (state.households.length === 0) {
    return (
      <GlassCard>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0"><FileBarChart className="w-3.5 h-3.5" /></span> Family Reports
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">You&apos;re not part of a household yet - create or join one from the Family cluster to see a shared report here.</p>
        </CardContent>
      </GlassCard>
    )
  }

  return (
    <div className="space-y-4">
      {state.households.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {state.households.map((h) => (
            <button
              key={h.id}
              onClick={() => selectHousehold(h.id)}
              className={`text-sm px-3 py-1.5 border ${h.id === state.currentHouseholdId ? "bg-primary text-primary-foreground border-primary" : "border-input"}`}
            >
              {h.name}
            </button>
          ))}
        </div>
      )}

      <GlassCard>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0"><FileBarChart className="w-3.5 h-3.5" /></span> {currentHousehold?.name ?? "Family"} Report
          </CardTitle>
          <CardDescription>Spending, budgets, bills, and contributions for this month, at a glance</CardDescription>
        </CardHeader>
        <CardContent>
          {!state.report ? (
            <p className="text-sm text-muted-foreground text-center py-8">Loading report...</p>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="p-3 bg-muted rounded-lg">
                  <p className="text-xs text-muted-foreground">Spent this month</p>
                  <p className="text-lg font-bold">{currencySymbol}{state.report.householdSpending.total.toLocaleString()}</p>
                </div>
                <div className="p-3 bg-muted rounded-lg">
                  <p className="text-xs text-muted-foreground">Budget used</p>
                  <p className="text-lg font-bold">
                    {state.report.budgetPerformance.totalBudget > 0
                      ? `${Math.min(100, Math.round((state.report.budgetPerformance.totalSpent / state.report.budgetPerformance.totalBudget) * 100))}%`
                      : "—"}
                  </p>
                </div>
                <div className="p-3 bg-muted rounded-lg">
                  <p className="text-xs text-muted-foreground">Monthly bill burden</p>
                  <p className="text-lg font-bold">{currencySymbol}{state.report.billBurden.totalMonthlyCommitted.toLocaleString()}</p>
                  <p className="text-xs text-muted-foreground">{state.report.billBurden.paidCount}/{state.report.billBurden.paidCount + state.report.billBurden.unpaidCount} paid</p>
                </div>
                <div className="p-3 bg-muted rounded-lg">
                  <p className="text-xs text-muted-foreground">Savings progress</p>
                  <p className="text-lg font-bold">
                    {state.report.savingsProgress.totalTarget > 0
                      ? `${currencySymbol}${state.report.savingsProgress.totalSaved.toLocaleString()} / ${currencySymbol}${state.report.savingsProgress.totalTarget.toLocaleString()}`
                      : "No active goals"}
                  </p>
                </div>
              </div>

              {state.report.householdSpending.byCategory.length > 0 && (
                <div className="space-y-1">
                  {state.report.householdSpending.byCategory.map((c) => {
                    const cat = getCategory(c.category)
                    return (
                      <div key={c.category} className="flex items-center justify-between text-sm p-2 bg-muted rounded">
                        <span>{cat?.icon} {cat?.label || c.category}</span>
                        <span className="font-medium">{currencySymbol}{c.amount.toLocaleString()}</span>
                      </div>
                    )
                  })}
                </div>
              )}

              <div className="text-sm text-muted-foreground">
                Contribution completion this month: {currencySymbol}{state.report.contributionAnalysis.householdActual.toLocaleString()} of {currencySymbol}{state.report.contributionAnalysis.householdTarget.toLocaleString()} planned
              </div>
            </div>
          )}
        </CardContent>
      </GlassCard>

      <GlassCard>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <span className="w-7 h-7 rounded-lg bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0"><Sparkles className="w-3.5 h-3.5" /></span> Family Alerts
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!state.insights ? (
            <p className="text-sm text-muted-foreground text-center py-8">Loading insights...</p>
          ) : state.insights.insights.length === 0 ? (
            <p className="text-sm text-muted-foreground">Everything looks steady for the household this month.</p>
          ) : (
            <div className="space-y-2">
              {state.insights.insights.map((insight) => (
                <div key={insight.id} className="flex items-start gap-2 text-sm p-3 bg-muted rounded-lg">
                  {insightIcon(insight.type, insight.iconColor)}
                  <span>{insight.message}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </GlassCard>

      <GlassCard>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <span className="w-7 h-7 rounded-lg bg-teal-500/15 text-teal-600 flex items-center justify-center shrink-0"><TrendingUp className="w-3.5 h-3.5" /></span> Family Forecast
          </CardTitle>
          <CardDescription>Combined balance, spending, and shared goals, projected forward from the household&apos;s own recent history</CardDescription>
        </CardHeader>
        <CardContent>
          {!state.forecast ? (
            <p className="text-sm text-muted-foreground text-center py-8">Loading forecast...</p>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <div className="p-3 bg-muted rounded-lg">
                  <p className="text-xs text-muted-foreground">Combined balance</p>
                  <p className="text-lg font-bold">{currencySymbol}{state.forecast.cashFlowForecast.currentBalance.toLocaleString()}</p>
                </div>
                <div className="p-3 bg-muted rounded-lg">
                  <p className="text-xs text-muted-foreground">Avg monthly income</p>
                  <p className="text-lg font-bold">{currencySymbol}{state.forecast.spendingForecast.averageMonthlyIncome.toLocaleString()}</p>
                </div>
                <div className="p-3 bg-muted rounded-lg">
                  <p className="text-xs text-muted-foreground">Projected next month spending</p>
                  <p className="text-lg font-bold">{currencySymbol}{state.forecast.spendingForecast.projectedNextMonthSpending.toLocaleString()}</p>
                </div>
              </div>

              {state.forecast.budgetOverrunRisk.length > 0 && (
                <div className="space-y-2">
                  {state.forecast.budgetOverrunRisk.map((risk) => (
                    <div key={risk.subjectId} className="flex items-start gap-2 text-sm p-3 bg-muted rounded-lg">
                      <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${risk.severity === "critical" ? "text-danger" : "text-warning"}`} />
                      <span>{risk.summary}</span>
                    </div>
                  ))}
                </div>
              )}

              {state.forecast.goalForecasts.length > 0 && (
                <div className="space-y-1">
                  {state.forecast.goalForecasts.map((g) => (
                    <div key={g.goalId} className="flex items-center justify-between text-sm p-2 bg-muted rounded">
                      <span>{g.name}</span>
                      <span className="text-muted-foreground">
                        {g.monthsToComplete === null ? "No recent contributions" : `~${g.monthsToComplete} mo to go`}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {state.forecast.upcomingBills.length > 0 && (
                <div className="text-sm text-muted-foreground">
                  {state.forecast.upcomingBills.length} shared bill{state.forecast.upcomingBills.length === 1 ? "" : "s"} still due this cycle, next: {state.forecast.upcomingBills[0].name} ({currencySymbol}{state.forecast.upcomingBills[0].amount.toLocaleString()})
                </div>
              )}
            </div>
          )}
        </CardContent>
      </GlassCard>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0"><Wallet className="w-3.5 h-3.5" /></span> Family What-If
          </CardTitle>
          <CardDescription>
            Decision support based on the household&apos;s own data, not professional financial, tax, or investment advice.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>One-time shared expense</Label>
              <Input type="number" placeholder="0" onChange={(e) => handleWhatIfChange("oneTimeExpense", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Monthly household income change %</Label>
              <Input type="number" placeholder="e.g. 10" onChange={(e) => handleWhatIfChange("monthlyIncomeChangePct", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Monthly shared expense change %</Label>
              <Input type="number" placeholder="e.g. 15" onChange={(e) => handleWhatIfChange("monthlyExpenseChangePct", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>New shared monthly commitment</Label>
              <Input type="number" placeholder="0" onChange={(e) => handleWhatIfChange("newMonthlyContribution", e.target.value)} />
            </div>
          </div>
          <Button onClick={handleRunWhatIf} disabled={runningWhatIf || !state.currentHouseholdId}>
            <Sparkles className="w-4 h-4 mr-2" />
            {runningWhatIf ? "Calculating..." : "Run scenario"}
          </Button>
          {whatIfError && (
            <Alert variant="destructive">
              <AlertDescription>{whatIfError}</AlertDescription>
            </Alert>
          )}

          {whatIfResult && (
            <div className="space-y-4 pt-2">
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
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
