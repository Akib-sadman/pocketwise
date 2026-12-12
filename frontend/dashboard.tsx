"use client"

import { useState, useMemo, useEffect } from "react"
import axios from "axios"
import { CreditCard, DollarSign, PieChart, TrendingUp, TrendingDown, Wallet, AlertCircle, Target, ArrowRight, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { ChartContainer, ChartTooltip } from "@/components/ui/chart"
import { ResponsiveContainer, XAxis, YAxis, BarChart, Bar, CartesianGrid, ReferenceLine } from "recharts"
import { AppShell } from "./components/app-shell"
import AddExpenseModal from "./add-expense-modal"
import type { TransactionType } from "./contexts/expense-context"
import { useExpense, effectiveSpendAmount } from "./contexts/expense-context"
import { useAuth } from "./contexts/auth-context"
import { useGoals } from "./contexts/goals-context"
import type { DashboardLayout } from "@/lib/dashboard-layout"
import { useChartAnimation } from "@/hooks/use-chart-animation"
import { GradientStatCard } from "@/components/ui/gradient-stat-card"
import { StatTile } from "@/components/ui/stat-tile"
import { hoverLift } from "@/lib/motion"
import { cn } from "@/lib/utils"
import { useInView } from "@/hooks/use-in-view"
import { usePerformance } from "@/contexts/performance-context"





const dashboardLayoutInsight: Record<DashboardLayout, string> = {
  "saving-focused": "Your savings goals and savings rate are front and center below.",
  "debt-focused": "Your debt payoff progress is front and center below.",
  "spending-control": "Your budget status and spending trends are front and center below.",
  advanced: "Cash flow and deeper analytics are front and center below.",
  beginner: "We're keeping things simple - balance, bills, and guided insights below.",
}
import { getCategory } from "@/lib/categories"
import { useRouter } from "next/navigation"
import { API_BASE } from "@/lib/api-base"
import { getCurrencySymbol, formatMoney } from "./lib/currency"
import { SetupChecklist } from "@/components/setup-checklist"

interface DashboardSummary {
  availableBalance: number
  accountCount: number
  monthIncome: number
  monthExpenses: number
  monthSavings: number
  monthSaved?: number
  previousMonthExpenses: number
  expenseChangePercent: number | null
  upcomingBills: { id: string; name: string; category: string; amount: number; dueDay: number; householdId: string | null; householdName: string | null; personal: boolean }[]
  upcomingBillsTotalCount: number
  upcomingBillsTotalAmount: number
}

interface DashboardInsight {
  id: number
  type: string
  message: string
  iconColor?: string
}









function BudgetRing({ percent }: { percent: number }) {
  const clamped = Math.min(100, Math.max(0, percent))
  const color = percent > 100 ? "hsl(var(--danger))" : percent > 80 ? "hsl(var(--warning))" : "hsl(var(--success))"
  const radius = 40
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (clamped / 100) * circumference
  return (
    <svg width={140} height={140} viewBox="0 0 100 100" className="-rotate-90">
      <circle cx="50" cy="50" r={radius} fill="none" strokeWidth="10" className="stroke-muted" />
      <circle
        cx="50"
        cy="50"
        r={radius}
        fill="none"
        strokeWidth="10"
        strokeLinecap="round"
        stroke={color}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        className="transition-all duration-700 ease-out"
      />
    </svg>
  )
}


export default function PocketwiseDashboard() {
  const chartAnimation = useChartAnimation()
  const { performanceMode } = usePerformance()



  const { ref: chartCardRef, inView: chartCardInView } = useInView<HTMLDivElement>()
  const router = useRouter()
  const { getMonthlyExpenses, state } = useExpense()
  const { state: authState } = useAuth()
  const { state: goalsState } = useGoals()
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [summaryError, setSummaryError] = useState(false)
  const [insights, setInsights] = useState<DashboardInsight[]>([])
  const [addModalType, setAddModalType] = useState<TransactionType | null>(null)


  const currencySymbol = getCurrencySymbol(authState.user?.preferences.currency)









  // Refetch whenever the transaction list changes, so the server-computed
  // balance/income/expense cards reflect what was just added, edited or deleted.
  useEffect(() => {
    let cancelled = false
    axios
      .get(`${API_BASE}/api/v1/dashboard/summary`, { withCredentials: true })
      .then((res) => {
        if (cancelled) return
        setSummary(res.data.data)
        setSummaryError(false)
      })
      .catch((err) => {
        if (cancelled) return
        console.error("Error loading dashboard summary:", err)
        setSummaryError(true)
      })
    return () => {
      cancelled = true
    }
  }, [state.expenses])

  useEffect(() => {
    axios
      .get(`${API_BASE}/api/v1/insights`, { withCredentials: true })
      .then((res) => setInsights(res.data.data.filter((i: DashboardInsight) => i.type === "alert")))
      .catch((err) => console.error("Error loading insights:", err))
  }, [])





















  const monthlyExpenses = getMonthlyExpenses()
  const totalExpenses = summary?.monthExpenses ?? monthlyExpenses.reduce((sum, e) => sum + effectiveSpendAmount(e), 0)
  // The overall monthly budget wins when set; otherwise the category limits add up to it.
  const budgetLimit = state.monthlyBudget ?? state.totalBudget ?? 0
  const budgetRemaining = budgetLimit - totalExpenses
  const budgetStatus = useMemo(() => {
    const spentByCategory = new Map<string, number>()
    monthlyExpenses.forEach((e) => {
      spentByCategory.set(e.category, (spentByCategory.get(e.category) || 0) + effectiveSpendAmount(e))
    })
    return Object.keys(state.budgets).filter((category) => state.budgets[category] > 0).map((category) => {
      const spent = spentByCategory.get(category) || 0
      const budget = state.budgets[category]
      const percentage = budget ? Math.round((spent / budget) * 100) : 0
      return { category, spent, budget, percentage }
    })
  }, [monthlyExpenses, state.budgets])


  const getCategoryEmoji = (name: string) => {
    const n = (name || "").toLowerCase()
    if (n.includes("grocery")) return "🛒"
    if (n.includes("food") || n.includes("dining")) return "🍽️"
    if (n.includes("transport") || n.includes("ride") || n.includes("fuel")) return "🚌"
    if (n.includes("shop") || n.includes("clothes") || n.includes("fashion")) return "🛍️"
    if (n.includes("entertain") || n.includes("movie") || n.includes("games")) return "🎮"
    if (n.includes("bill") || n.includes("utilit") || n.includes("electric")) return "💡"
    if (n.includes("health") || n.includes("medical") || n.includes("pharma")) return "🩺"
    if (n.includes("educat") || n.includes("tuition")) return "🎓"
    if (n.includes("travel") || n.includes("flight")) return "✈️"
    if (n.includes("rent") || n.includes("mortgage")) return "🏠"
    return "✨"
  }


  const capitalizeFirstWord = (label?: string) => {
    if (!label) return ""
    const trimmed = label.trim()
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
  }


  const currentMonth = useMemo(() => {
    const now = new Date()
    return now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  }, [])




  const categoryTotals = useMemo(() => {
    const labels: Record<string, string> = {
      food: "Food & Dining",
      transport: "Transportation",
      shopping: "Shopping",
      entertainment: "Entertainment",
      bills: "Bills & Utilities",
      healthcare: "Healthcare",
      education: "Education",
      travel: "Travel",
      groceries: "Groceries",
      other: "Other",
    }
    const totals = new Map<string, number>()
    monthlyExpenses.forEach((e) => {
      totals.set(e.category, (totals.get(e.category) || 0) + effectiveSpendAmount(e))
    })
    return Array.from(totals.entries())
      .map(([key, value]) => ({ name: labels[key] || capitalizeFirstWord(key), value }))
      .filter((cat) => cat.value > 0)
      .sort((a, b) => b.value - a.value)
  }, [monthlyExpenses])

  const topCategory = categoryTotals.length > 0 
    ? categoryTotals.reduce((max, category) => (category.value > max.value ? category : max)).name 
    : "No expenses"


  const weeklySpendingData = useMemo(() => {
    const weeks = Array.from({ length: 5 }, (_, i) => ({
      week: `Wk ${i + 1}`,
      amount: 0,
    }))

    monthlyExpenses.forEach((expense) => {
      const weekOfMonth = Math.ceil(new Date(expense.date).getDate() / 7)
      weeks[weekOfMonth - 1].amount += effectiveSpendAmount(expense)
    })

    // Weeks that haven't happened yet would only be empty bars.
    return weeks.slice(0, Math.ceil(new Date().getDate() / 7))
  }, [monthlyExpenses])




  // A trend needs a few points to mean anything - until then show a friendly placeholder.
  const dailySpendingData = useMemo(() => {
    const now = new Date()
    const today = now.getDate()
    const month = now.toLocaleString(undefined, { month: "short" })
    const days = Array.from({ length: today }, (_, i) => ({ day: String(i + 1), label: `${month} ${i + 1}`, amount: 0 }))
    monthlyExpenses.forEach((expense) => {
      const d = new Date(expense.date).getDate()
      if (d >= 1 && d <= today) days[d - 1].amount += effectiveSpendAmount(expense)
    })
    return days
  }, [monthlyExpenses])
  const averageDailySpend = dailySpendingData.length > 0 ? dailySpendingData.reduce((sum, d) => sum + d.amount, 0) / dailySpendingData.length : 0

  const hasWeeklySpending = weeklySpendingData.some((week) => week.amount > 0)
  const spendingDays = new Set(monthlyExpenses.filter((e) => effectiveSpendAmount(e) > 0).map((e) => new Date(e.date).toDateString())).size
  const hasEnoughForChart = spendingDays >= 3
  const hasBudgetRing = budgetLimit > 0










  const upcomingBills = summary?.upcomingBills ?? []





  const topGoals = useMemo(
    () =>
      goalsState.goals
        .filter((g) => g.isActive && !g.isAchieved)
        .sort((a, b) => b.percentComplete - a.percentComplete)
        .slice(0, 3),
    [goalsState.goals]
  )

  const recentTransactions = useMemo(
    () =>
      [...state.expenses]
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .slice(0, 5),
    [state.expenses]
  )






  const hasTopGoals = topGoals.length > 0
  const hasRecentTransactions = recentTransactions.length > 0

  const chartConfig = {
    amount: {
      label: "Amount",
      color: "hsl(var(--primary))",
    },
  }

  const openAddModal = (type: TransactionType) => setAddModalType(type)

  return (
    <AppShell>
      <div className="p-4 lg:p-6 space-y-4 sm:space-y-6">
        {}
        <div className="space-y-1 sm:space-y-2">
          <h2 className="text-xl sm:text-2xl font-bold text-foreground">
            Welcome back, {authState.user?.name || "User"}!
          </h2>
          <p className="text-muted-foreground">{currentMonth} Overview</p>
          {authState.user?.onboarding?.dashboardLayout && (
            <p className="hidden sm:block text-sm text-primary">
              {dashboardLayoutInsight[authState.user.onboarding.dashboardLayout]}
            </p>
          )}
        </div>

        {state.hasLoadedInitialData && summary && goalsState.hasLoaded && (
          <SetupChecklist
            hasTransaction={state.expenses.length > 0}
            hasAccount={summary.accountCount > 0}
            hasBudget={budgetLimit > 0}
            hasGoal={goalsState.goals.length > 0}
            onAddTransaction={() => openAddModal("expense")}
          />
        )}
        <AddExpenseModal open={addModalType !== null} onOpenChange={(open) => !open && setAddModalType(null)} defaultType={addModalType ?? undefined} />

        <GradientStatCard
          label="Total Balance"
          tone="brand"
          reveal
          value={summaryError ? "—" : !summary ? "…" : summary.accountCount === 0 ? "—" : undefined}
          countUp={
            summary && !summaryError && summary.accountCount > 0
              ? { value: summary.availableBalance, format: (n) => formatMoney(n, currencySymbol) }
              : undefined
          }
          valueClassName="text-4xl"
          subtitle={
            summaryError ? (
              "Could not load balance"
            ) : !summary ? (
              "Loading..."
            ) : summary.accountCount === 0 ? (
              <button
                type="button"
                onClick={() => router.push("/insights?tab=accounts")}
                className="underline underline-offset-2 hover:text-white inline-flex items-center gap-1"
              >
                Add an account to track your balance <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : summary.monthSavings > 0 ? (
              <>
                <TrendingUp className="w-3.5 h-3.5" />
                {formatMoney(summary.monthSavings, currencySymbol, { showPlus: true })} net this month
              </>
            ) : summary.monthSavings < 0 ? (
              <>
                <TrendingDown className="w-3.5 h-3.5" />
                {formatMoney(summary.monthSavings, currencySymbol)} net this month
              </>
            ) : (
              "No change this month"
            )
          }
        />

        {}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {}
          <GradientStatCard
            label="Income"
            tone="teal"
            icon={TrendingUp}
            reveal
            countUp={{ value: summary?.monthIncome ?? 0, format: (n) => formatMoney(n, currencySymbol) }}
            subtitle="This month"
          />

          <GradientStatCard
            label="Expenses"
            tone="blue"
            icon={DollarSign}
            reveal
            countUp={{ value: totalExpenses, format: (n) => formatMoney(n, currencySymbol) }}
            subtitle={





              summary?.expenseChangePercent == null ? (
                "No prior month to compare"
              ) : summary.expenseChangePercent > 0 ? (
                <>
                  <TrendingUp className="w-3 h-3" />
                  +{summary.expenseChangePercent}% from last month
                </>
              ) : summary.expenseChangePercent === 0 ? (



                "No change from last month"
              ) : (
                <>
                  <TrendingDown className="w-3 h-3" />
                  {summary.expenseChangePercent}% from last month
                </>
              )
            }
          />

          {}
          <StatTile
            label="Savings"
            icon={PieChart}
            tone={(summary?.monthSavings ?? 0) < 0 ? "negative" : "positive"}
            value={formatMoney(summary?.monthSavings ?? 0, currencySymbol)}
            subtitle={
              (summary?.monthSaved ?? 0) > 0
                ? `Income minus expenses, with ${formatMoney(summary?.monthSaved ?? 0, currencySymbol)} put into savings`
                : "Income minus expenses this month"
            }
          />

          {budgetLimit > 0 ? (
            <StatTile
              label="Budget Remaining"
              icon={Wallet}
              tone={budgetRemaining < 0 ? "negative" : "positive"}
              value={formatMoney(budgetRemaining, currencySymbol)}
              subtitle={
                budgetRemaining < 0
                  ? `Over budget by ${Math.round((-budgetRemaining / budgetLimit) * 100)}%`
                  : `${Math.round((budgetRemaining / budgetLimit) * 100)}% of budget left`
              }
            />
          ) : (
            <StatTile
              label="Budget Remaining"
              icon={Wallet}
              tone="neutral"
              value="—"
              subtitle={
                <button type="button" onClick={() => router.push("/planning?tab=budgets")} className="text-primary hover:underline inline-flex items-center gap-1">
                  Set a monthly budget <ArrowRight className="w-3 h-3" />
                </button>
              }
            />
          )}
        </div>

        {}
        {!state.hasLoadedInitialData ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4" aria-hidden="true">
            <div className={cn("lg:col-span-2 h-[380px] rounded-lg border bg-card", !performanceMode && "motion-safe:animate-pulse")} />
            <div className={cn("h-[380px] rounded-lg border bg-card", !performanceMode && "motion-safe:animate-pulse")} />
          </div>
        ) : (hasWeeklySpending || hasBudgetRing) && (







          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {hasWeeklySpending && (
              <Card
                ref={chartCardRef}
                className={cn(
                  hoverLift,
                  hasBudgetRing ? "lg:col-span-2" : "lg:col-span-3",
                  "transition-[opacity,transform] duration-motion-slow ease-motion",
                  !chartCardInView && "opacity-0 translate-y-2"
                )}
              >
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0">
                      <TrendingUp className="w-3.5 h-3.5" />
                    </span>
                    Daily Spending
                  </CardTitle>
                  <CardDescription>Each day this month, with your daily average</CardDescription>
                </CardHeader>
                <CardContent>
                  {hasEnoughForChart ? (
                    <ChartContainer config={chartConfig} className="h-[260px] sm:h-[300px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={dailySpendingData} margin={{ top: 12, right: 8, left: 0, bottom: 4 }} barCategoryGap="12%">
                          <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border" />
                          <XAxis dataKey="day" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} minTickGap={10} />
                          <YAxis
                            width={48}
                            tick={{ fontSize: 12 }}
                            axisLine={false}
                            tickLine={false}
                            allowDecimals={false}
                            tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))}
                          />
                          <ChartTooltip
                            cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }}
                            content={({ active, payload, label }) => {
                              if (active && payload && payload.length) {
                                return (
                                  <div className="bg-background p-3 border rounded-lg shadow-lg">
                                    <p className="font-medium">{payload[0].payload?.label ?? label}</p>
                                    <p className="text-sm text-primary">{formatMoney(Number(payload[0].value ?? 0), currencySymbol)}</p>
                                  </div>
                                )
                              }
                              return null
                            }}
                          />
                          {averageDailySpend > 0 && <ReferenceLine y={averageDailySpend} stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4" />}
                          <Bar dataKey="amount" fill="hsl(var(--primary))" radius={0} maxBarSize={20} isAnimationActive={chartAnimation} />
                        </BarChart>
                      </ResponsiveContainer>
                    </ChartContainer>
                  ) : (
                    <div className="h-[160px] flex flex-col items-center justify-center text-center gap-1 rounded-lg bg-muted/40 px-4">
                      <p className="text-sm font-medium">Not enough data for a trend yet</p>
                      <p className="text-xs text-muted-foreground">
                        Log spending on a few different days and your weekly pattern will show up here.
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {hasBudgetRing && (
              <Card className={cn(hoverLift, !hasWeeklySpending && "lg:col-span-3")}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                      <Target className="w-3.5 h-3.5" />
                    </span>
                    Budget Usage
                  </CardTitle>
                  <CardDescription>This month</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col items-center justify-center py-2">
                  <div className="relative">
                    <BudgetRing percent={Math.round((totalExpenses / budgetLimit) * 100)} />
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-2xl font-bold">
                        {Math.round((totalExpenses / budgetLimit) * 100)}%
                      </span>
                      <span className="text-xs text-muted-foreground">used</span>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground mt-3">
                    {formatMoney(totalExpenses, currencySymbol)} / {formatMoney(budgetLimit, currencySymbol)}
                  </p>
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <StatTile
            label="Top Category"
            icon={PieChart}
            tone="neutral"
            value={topCategory}
            subtitle={`${formatMoney(categoryTotals.length > 0 ? categoryTotals[0].value : 0, currencySymbol)} spent this month`}
          />

          <StatTile
            label="Upcoming Bills"
            icon={CreditCard}
            tone="orange"
            value={formatMoney(summary?.upcomingBillsTotalAmount ?? 0, currencySymbol)}
            subtitle={`${summary?.upcomingBillsTotalCount ?? 0} bill${(summary?.upcomingBillsTotalCount ?? 0) === 1 ? "" : "s"} due`}
          />
        </div>

        {}
        {(hasTopGoals || hasRecentTransactions) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {hasTopGoals && (
              <Card className={cn(hoverLift, !hasRecentTransactions && "lg:col-span-2")}>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-muted text-muted-foreground flex items-center justify-center shrink-0">
                        <Target className="w-3.5 h-3.5" />
                      </span>
                      Goals
                    </CardTitle>
                    <CardDescription>Your top savings goals</CardDescription>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => router.push("/goals")}>
                    View all
                    <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </CardHeader>
                <CardContent className="space-y-4">
                  {topGoals.map((goal) => (
                    <div key={goal.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium">{goal.name}</span>
                        <span className="text-muted-foreground">
                          {formatMoney(goal.savedAmount, currencySymbol)} / {formatMoney(goal.targetAmount, currencySymbol)}
                        </span>
                      </div>
                      <Progress value={Math.min(100, goal.percentComplete)} className="h-2" />
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {hasRecentTransactions && (
              <Card className={cn(hoverLift, !hasTopGoals && "lg:col-span-2")}>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-success/15 text-success flex items-center justify-center shrink-0">
                        <Clock className="w-3.5 h-3.5" />
                      </span>
                      Recent Transactions
                    </CardTitle>
                    <CardDescription>Your latest activity</CardDescription>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => router.push("/insights?tab=transactions")}>
                    View all
                    <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </CardHeader>
                <CardContent className="space-y-3">
                  {recentTransactions.map((tx) => {
                    const meta = getCategory(tx.category)
                    return (
                      <div key={tx.id} className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 bg-muted flex items-center justify-center text-base shrink-0">
                            {meta?.icon || "✨"}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">{tx.vendor}</p>
                            <p className="text-xs text-muted-foreground">
                              {meta?.label ?? tx.category} · {new Date(tx.date).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                        <span
                          className={cn(
                            "text-sm font-semibold shrink-0 tabular-nums",
                            tx.type === "income" ? "text-success" : tx.type === "expense" ? "text-danger" : "text-foreground"
                          )}
                        >
                          {formatMoney(tx.type === "expense" ? -tx.amount : tx.amount, currencySymbol, { showPlus: tx.type === "income" })}
                        </span>
                      </div>
                    )
                  })}
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {}
        {upcomingBills.length > 0 && (
          <Card className={hoverLift}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-warning/15 text-warning flex items-center justify-center shrink-0">
                  <CreditCard className="w-3.5 h-3.5" />
                </span>
                Upcoming Bills
              </CardTitle>
              <CardDescription>Unpaid personal and household bills, by due day</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {upcomingBills.map((bill) => (
                  <div key={bill.id} className="flex items-center justify-between p-3 bg-muted rounded-lg">
                    <div className="flex items-center space-x-3">
                      <div className="w-8 h-8 bg-warning/15 flex items-center justify-center shrink-0">
                        <CreditCard className="w-4 h-4 text-warning" />
                      </div>
                      <div>
                        <p className="font-medium text-sm">{bill.name}</p>
                        <p className="text-xs text-muted-foreground">Due day {bill.dueDay} · {bill.personal ? "Personal" : bill.householdName}</p>
                      </div>
                    </div>
                    <span className="font-semibold text-sm tabular-nums">{formatMoney(bill.amount, currencySymbol)}</span>
                  </div>
                ))}
                {summary && summary.upcomingBillsTotalCount > upcomingBills.length && (
                  <p className="text-xs text-muted-foreground text-center pt-1">
                    +{summary.upcomingBillsTotalCount - upcomingBills.length} more unpaid bill{summary.upcomingBillsTotalCount - upcomingBills.length === 1 ? "" : "s"}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {}
        {insights.length > 0 && (
          <Card className={hoverLift}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-danger/15 text-danger flex items-center justify-center shrink-0">
                  <AlertCircle className="w-3.5 h-3.5" />
                </span>
                AI Alerts
              </CardTitle>
              <CardDescription>Rule-based alerts from your recent activity</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {insights.map((insight) => (
                  <div key={insight.id} className="flex items-center gap-3 p-3 bg-muted rounded-lg">
                    {}
                    <div className="w-8 h-8 bg-background flex items-center justify-center shrink-0">
                      <AlertCircle className={`w-4 h-4 ${insight.iconColor || "text-red-500"}`} />
                    </div>
                    <p className="text-sm">{insight.message}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {}
        {budgetStatus.length > 0 && (
          <Card className={hoverLift}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                  <PieChart className="w-3.5 h-3.5" />
                </span>
                Budget Status
              </CardTitle>
              <CardDescription>How you&apos;re doing with your budget categories</CardDescription>
            </CardHeader>
            <CardContent>
              {}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {budgetStatus.slice(0, 10).map((status, index) => {
                  const percent = Math.min(100, Math.max(0, Math.round(status.percentage || 0)))
                  const barColor = status.percentage > 100
                    ? 'bg-danger'
                    : status.percentage > 80
                    ? 'bg-warning'
                    : 'bg-success'
                  return (
                    <div
                      key={index}
                      className={cn(
                        "rounded-xl p-3 space-y-2.5",
                        performanceMode ? "bg-muted" : "bg-glass backdrop-blur-glass border border-glass-border"
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="text-2xl shrink-0">{getCategoryEmoji(status.category)}</div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">{capitalizeFirstWord(status.category)}</p>
                          <p className="text-xs text-muted-foreground">{percent}% used</p>
                        </div>
                      </div>
                      <div className="h-1.5 w-full bg-background/60 overflow-hidden">
                        <div className={cn("h-full", barColor)} style={{ width: `${percent}%` }} />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {formatMoney(status.spent, currencySymbol)} / {formatMoney(status.budget, currencySymbol)}
                      </p>
                    </div>
                  )
                })}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  )
}