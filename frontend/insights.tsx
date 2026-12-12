"use client"

import { Suspense, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import axios from "axios"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { AppShell } from "./components/app-shell"
import { useReports } from "./contexts/reports-context"
import { useExpense } from "./contexts/expense-context"
import { InsightsOverview } from "@/components/insights/overview-tab"
import { InsightsSpending } from "@/components/insights/spending-tab"
import { InsightsCashFlow } from "@/components/insights/cash-flow-tab"
import { InsightsReports } from "@/components/insights/reports-tab"
import type { AnalyticsData } from "@/lib/analytics-api"
import ExpenseHistory from "./expense-history"
import Accounts from "./accounts"
import { API_BASE } from "@/lib/api-base"

const TABS = ["overview", "transactions", "accounts", "spending", "cashflow", "reports"] as const
type InsightsTab = (typeof TABS)[number]

function InsightsTabs() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const tabParam = searchParams.get("tab")
  const activeTab: InsightsTab = (TABS as readonly string[]).includes(tabParam || "") ? (tabParam as InsightsTab) : "overview"

  const { state, refreshReport, refreshForecast } = useReports()
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null)
  const [analyticsError, setAnalyticsError] = useState(false)

  const { state: expenseState } = useExpense()

  // Refetch whenever the transaction list changes (the same trigger the dashboard uses), so the report, forecast and
  // analytics cards reflect a transaction that was just added, edited or deleted.
  useEffect(() => {
    let cancelled = false
    refreshReport()
    refreshForecast()
    axios
      .get(`${API_BASE}/api/v1/analytics`, { withCredentials: true })
      .then((res) => {
        if (cancelled) return
        setAnalytics(res.data.data)
        setAnalyticsError(false)
      })
      .catch((err) => {
        if (cancelled) return
        console.error("Error loading analytics:", err)
        setAnalyticsError(true)
      })
    return () => {
      cancelled = true
    }
  }, [expenseState.expenses])

  const setTab = (tab: string) => {
    router.replace(`/insights?tab=${tab}`, { scroll: false })
  }

  return (
    <Tabs value={activeTab} onValueChange={setTab} className="space-y-6">
      <TabsList className="w-full justify-start overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,black_calc(100%-28px),transparent)] sm:[mask-image:none] sm:w-auto">
        <TabsTrigger value="overview" className="shrink-0">Overview</TabsTrigger>
        <TabsTrigger value="transactions" className="shrink-0">Transactions</TabsTrigger>
        <TabsTrigger value="accounts" className="shrink-0">Accounts</TabsTrigger>
        <TabsTrigger value="spending" className="shrink-0">Spending</TabsTrigger>
        <TabsTrigger value="cashflow" className="shrink-0">Cash Flow</TabsTrigger>
        <TabsTrigger value="reports" className="shrink-0">Reports</TabsTrigger>
      </TabsList>

      <TabsContent value="overview">
        <InsightsOverview report={state.report} error={state.reportError} analytics={analytics} analyticsError={analyticsError} />
      </TabsContent>

      <TabsContent value="transactions">
        <ExpenseHistory />
      </TabsContent>

      <TabsContent value="accounts">
        <Accounts />
      </TabsContent>

      <TabsContent value="spending">
        <InsightsSpending analytics={analytics} error={analyticsError} />
      </TabsContent>

      <TabsContent value="cashflow">
        <InsightsCashFlow forecast={state.forecast} error={state.forecastError} />
      </TabsContent>

      <TabsContent value="reports">
        <InsightsReports />
      </TabsContent>
    </Tabs>
  )
}

export default function Insights() {
  return (
    <AppShell>
      <div className="p-4 lg:p-6 space-y-6">
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-foreground">Insights</h2>
          <p className="hidden sm:block text-muted-foreground">Your transactions and accounts, plus spending trends, cash flow and reports.</p>
        </div>
        {}
        <Suspense fallback={null}>
          <InsightsTabs />
        </Suspense>
      </div>
    </AppShell>
  )
}
