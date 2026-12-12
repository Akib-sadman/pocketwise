"use client"

import { useEffect, useState } from "react"
import axios from "axios"
import { Landmark, Wallet, PiggyBank, Save, Info, Globe } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Progress } from "@/components/ui/progress"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { LinkGrid, type ClusterLink } from "@/components/cluster-index"
import { useAuth } from "@/contexts/auth-context"
import { useExpense } from "@/contexts/expense-context"
import { CURRENCIES } from "@/lib/currencies"
import { DATE_FORMAT_OPTIONS, NUMBER_FORMAT_OPTIONS, MONTH_START_OPTIONS } from "@/lib/region-options"
import { API_BASE } from "@/lib/api-base"
import { useMonthExpenses } from "@/hooks/use-month-expenses"

const browserTimezone = () => (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "")

export function FinanceTab() {
  const { state: authState, updateProfile } = useAuth()
  const { state: expenseState, setMonthlyBudget } = useExpense()
  const [currency, setCurrency] = useState(authState.user?.preferences.currency || "BDT")
  const [exchangeRatePreference, setExchangeRatePreference] = useState<"manual" | "automatic">(
    authState.user?.preferences.exchangeRatePreference || "manual"
  )
  const [monthlyBudgetGoal, setMonthlyBudgetGoal] = useState(expenseState.monthlyBudget ?? 0)
  // Budgets load separately from this page, so follow the stored value until the user edits it -
  // otherwise saving other finance settings could overwrite the budget with a stale 0.
  const [budgetTouched, setBudgetTouched] = useState(false)
  useEffect(() => {
    if (!budgetTouched) setMonthlyBudgetGoal(expenseState.monthlyBudget ?? 0)
  }, [expenseState.monthlyBudget, budgetTouched])
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null)

  const onboardingAnswers = (authState.user?.onboarding?.answers || {}) as Record<string, string | undefined>
  const [region, setRegion] = useState(onboardingAnswers.region || "")
  const [timezone, setTimezone] = useState(onboardingAnswers.timezone || browserTimezone())
  const [dateFormat, setDateFormat] = useState(onboardingAnswers.dateFormat || DATE_FORMAT_OPTIONS[0].value)
  const [numberFormat, setNumberFormat] = useState(onboardingAnswers.numberFormat || NUMBER_FORMAT_OPTIONS[0].value)
  const [monthStart, setMonthStart] = useState(onboardingAnswers.monthStart || "1")
  const [isSavingRegion, setIsSavingRegion] = useState(false)
  const [regionMessage, setRegionMessage] = useState<{ type: "success" | "error"; text: string } | null>(null)

  const currentCurrency = CURRENCIES.find((c) => c.value === currency)
  const totalExpenses = useMonthExpenses()
  const budgetProgress = monthlyBudgetGoal > 0 ? (totalExpenses / monthlyBudgetGoal) * 100 : 0

  const links: ClusterLink[] = [
    { label: "Accounts", description: "Add, rename, archive accounts", icon: Wallet, colorClass: "bg-green-500/10 text-green-600", href: "/insights?tab=accounts" },
    { label: "Budgets", description: "Monthly and category budgets", icon: PiggyBank, colorClass: "bg-blue-500/10 text-blue-600", href: "/planning?tab=budgets" },
  ]

  const handleSave = async () => {
    setIsSaving(true)
    setMessage(null)
    const result = await updateProfile({
      preferences: {
        theme: authState.user?.preferences.theme || "system",
        notifications: authState.user?.preferences.notifications ?? true,
        language: authState.user?.preferences.language || "en",
        currency,
        exchangeRatePreference,
      },
    })

    // Same overall monthly budget as Planning > Budgets; 0 clears it.
    let budgetResult: { success: boolean; error?: string } = { success: true }
    if (budgetTouched && monthlyBudgetGoal !== (expenseState.monthlyBudget ?? 0)) {
      budgetResult = await setMonthlyBudget(monthlyBudgetGoal > 0 ? monthlyBudgetGoal : null)
      if (budgetResult.success) setBudgetTouched(false)
    }

    setMessage(
      !budgetResult.success
        ? { type: "error", text: budgetResult.error || "Failed to save the monthly budget" }
        : result.success
        ? { type: "success", text: "Finance settings updated successfully!" }
        : { type: "error", text: result.error || "Failed to update finance settings" }
    )
    setIsSaving(false)
  }

  const handleSaveRegion = async () => {
    if (!authState.user) return
    setIsSavingRegion(true)
    setRegionMessage(null)
    try {
      const base = API_BASE
      await axios.put(
        `${base}/api/v1/users/${authState.user.id}/onboarding`,
        { answers: { region, timezone, dateFormat, numberFormat, monthStart } },
        { withCredentials: true }
      )
      setRegionMessage({ type: "success", text: "Region settings updated successfully!" })
    } catch (err: any) {
      setRegionMessage({ type: "error", text: err?.response?.data?.error?.message || "Failed to update region settings" })
    } finally {
      setIsSavingRegion(false)
    }
  }

  return (
    <div className="space-y-4">
      <GlassCard>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Landmark className="w-4 h-4" />
            Currency & Regions
          </CardTitle>
          <CardDescription>Your account&apos;s base currency</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="currency">Base Currency</Label>
            <Select value={currency} onValueChange={setCurrency}>
              <SelectTrigger id="currency">
                <SelectValue placeholder="Select currency" />
              </SelectTrigger>
              <SelectContent>
                {CURRENCIES.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Balances and totals convert. Budgets, bills, goals and debts keep the numbers you entered.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="exchange-rate-preference">Exchange Rate Preference</Label>
            <Select value={exchangeRatePreference} onValueChange={(v) => setExchangeRatePreference(v as "manual" | "automatic")}>
              <SelectTrigger id="exchange-rate-preference">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="manual">Manual - I&apos;ll type in the rate myself</SelectItem>
                <SelectItem value="automatic">Automatic - pre-fill a live rate (still editable)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Alert>
            <Info className="h-4 w-4" />
            <AlertDescription>
              Applies when logging a transaction paid in a different currency than its account. An automatic rate is
              always today&apos;s latest rate, not necessarily the transaction&apos;s own date - and is never used as the
              basis for any calculation the app itself relies on.
            </AlertDescription>
          </Alert>

          <div className="space-y-3">
            <Label htmlFor="budget-goal">Monthly Budget</Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground font-medium">{currentCurrency?.symbol}</span>
              <Input id="budget-goal" type="number" value={monthlyBudgetGoal} onChange={(e) => {
                setBudgetTouched(true)
                setMonthlyBudgetGoal(Number.parseFloat(e.target.value) || 0)
              }} className="pl-8" placeholder="0" />
            </div>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>Current Month Progress</span>
                <span className={budgetProgress > 100 ? "text-red-600 font-medium" : "text-muted-foreground"}>{budgetProgress.toFixed(1)}%</span>
              </div>
              <Progress value={Math.min(budgetProgress, 100)} className={`h-2 ${budgetProgress > 100 ? "bg-red-500/10" : ""}`} />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Spent: {currentCurrency?.symbol}{totalExpenses.toLocaleString()}</span>
                <span>Goal: {currentCurrency?.symbol}{monthlyBudgetGoal.toLocaleString()}</span>
              </div>
            </div>
          </div>

          <Button onClick={handleSave} disabled={isSaving} className="w-full">
            <Save className="w-4 h-4 mr-2" />
            {isSaving ? "Saving..." : "Save Finance Settings"}
          </Button>

          {message && <p className={`text-sm ${message.type === "success" ? "text-green-600" : "text-destructive"}`}>{message.text}</p>}
        </CardContent>
      </GlassCard>

      <GlassCard>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="w-4 h-4" />
            Region & Format
          </CardTitle>
          <CardDescription>Reuses the answers you gave during onboarding - editable here anytime</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="region">Country / Region</Label>
            <Input id="region" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="e.g. Bangladesh" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="timezone">Time Zone</Label>
            <Input id="timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)} placeholder="e.g. Asia/Dhaka" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="date-format">Date Format</Label>
              <Select value={dateFormat} onValueChange={setDateFormat}>
                <SelectTrigger id="date-format">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DATE_FORMAT_OPTIONS.map((f) => (
                    <SelectItem key={f.value} value={f.value}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="number-format">Number Format</Label>
              <Select value={numberFormat} onValueChange={setNumberFormat}>
                <SelectTrigger id="number-format">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NUMBER_FORMAT_OPTIONS.map((f) => (
                    <SelectItem key={f.value} value={f.value}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="month-start">Budget Month Starts On</Label>
            <Select value={monthStart} onValueChange={setMonthStart}>
              <SelectTrigger id="month-start">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTH_START_OPTIONS.map((d) => (
                  <SelectItem key={d} value={d}>
                    Day {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button onClick={handleSaveRegion} disabled={isSavingRegion} className="w-full">
            <Save className="w-4 h-4 mr-2" />
            {isSavingRegion ? "Saving..." : "Save Region Settings"}
          </Button>

          {regionMessage && <p className={`text-sm ${regionMessage.type === "success" ? "text-green-600" : "text-destructive"}`}>{regionMessage.text}</p>}
        </CardContent>
      </GlassCard>

      <div className="space-y-3">
        <h3 className="text-sm font-medium text-muted-foreground">Manage</h3>
        <LinkGrid links={links} />
      </div>
    </div>
  )
}
