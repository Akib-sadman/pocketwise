"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import axios from "axios"
import { User, Users, Check, ArrowRight, Home, Mail } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useAuth } from "./contexts/auth-context"
import { useHousehold } from "./contexts/household-context"
import { toast } from "@/hooks/use-toast"
import { CURRENCIES } from "@/lib/currencies"
import { LANGUAGE_OPTIONS } from "@/lib/languages"
import { DATE_FORMAT_OPTIONS, NUMBER_FORMAT_OPTIONS, MONTH_START_OPTIONS } from "@/lib/region-options"
import { deriveDashboardLayout, DASHBOARD_LAYOUT_INFO, type DashboardLayout } from "@/lib/dashboard-layout"
import { usePerformance } from "@/contexts/performance-context"
import { cn } from "@/lib/utils"
import { API_BASE } from "@/lib/api-base"










interface OnboardingAnswers {
  context?: ("personal" | "family")[]
  incomeSource?: string
  incomeFrequency?: string
  helpWith?: string[]
  spendingFocus?: string[]
  financialGoals?: string[]
  currentBehavior?: string
  householdSize?: string
  householdMembers?: string[]
  expenseSharing?: string
  sharedCategories?: string[]
  familyGoals?: string






  region?: string
  dateFormat?: string
  numberFormat?: string
  timezone?: string
  monthStart?: string
}




const INCOME_SOURCE_OPTIONS = ["Salary", "Freelance", "Business", "Multiple sources", "Allowance", "Other"]
const INCOME_FREQUENCY_OPTIONS = ["Weekly", "Biweekly", "Monthly", "Irregular"]
const HELP_WITH_OPTIONS = [
  "Track spending",
  "Save money",
  "Manage bills",
  "Reduce overspending",
  "Pay debt",
  "Build emergency fund",
  "Understand finances",
  "Invest",
  "Everything",
]
const SPENDING_FOCUS_OPTIONS = ["Food", "Transport", "Housing", "Shopping", "Education", "Entertainment", "Travel", "Healthcare", "Other"]
const FINANCIAL_GOAL_OPTIONS = ["Emergency fund", "Device", "Car", "House", "Education", "Vacation", "Debt repayment", "Investment", "General savings"]
const CURRENT_BEHAVIOR_OPTIONS = ["Spreadsheet", "Notes", "Another app", "Bank statements", "Do not track", "Combination"]
const HOUSEHOLD_MEMBER_OPTIONS = ["Partner/spouse", "Parents", "Children", "Siblings", "Other"]
const SHARED_CATEGORY_OPTIONS = ["Groceries", "Rent", "Utilities", "School", "Transport", "Subscriptions", "Trips", "Family savings"]




function ChipGroup({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: string[]
  value: string | string[] | undefined
  onChange: (next: string | string[]) => void
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const selected = Array.isArray(value) ? value.includes(option) : value === option
          return (
            <Button
              key={option}
              type="button"
              size="sm"
              variant={selected ? "default" : "outline"}
              onClick={() => {
                if (Array.isArray(value)) {
                  onChange(value.includes(option) ? value.filter((v) => v !== option) : [...value, option])
                } else {
                  onChange(value === option ? "" : option)
                }
              }}
              className={selected ? "bg-primary text-primary-foreground" : ""}
            >
              {option}
            </Button>
          )
        })}
      </div>
    </div>
  )
}

const TOTAL_STEPS = 4

function apiBase() {
  return API_BASE
}





const STEP_CONTEXT = 1
const STEP_PERSONAL = 2
const STEP_FAMILY = 3
const STEP_PREFERENCES = 4
const STEP_DONE = 5

export default function Onboarding() {
  const router = useRouter()
  const { state: authState, dispatch: authDispatch } = useAuth()
  const { state: householdState, createHousehold, inviteMember } = useHousehold()



  const { reducedMotion, performanceMode } = usePerformance()
  const stepTransitionClass = reducedMotion || performanceMode ? "" : "animate-step-in"
  const [step, setStep] = useState(STEP_CONTEXT)
  const [answers, setAnswers] = useState<OnboardingAnswers>({})
  const [saving, setSaving] = useState(false)
  const [newHouseholdName, setNewHouseholdName] = useState("")
  const [creatingHousehold, setCreatingHousehold] = useState(false)
  const [createdHouseholdId, setCreatedHouseholdId] = useState<string | null>(null)
  const [inviteEmail, setInviteEmail] = useState("")
  const [inviting, setInviting] = useState(false)



  const [currency, setCurrency] = useState(authState.user?.preferences.currency || "BDT")
  const [language, setLanguage] = useState(authState.user?.preferences.language || "en")
  const [savingPreferences, setSavingPreferences] = useState(false)

  const saveStep = async (partial: Partial<OnboardingAnswers>) => {
    const merged = { ...answers, ...partial }
    setAnswers(merged)
    if (!authState.user) return
    try {
      await axios.put(`${apiBase()}/api/v1/users/${authState.user.id}/onboarding`, { answers: partial }, { withCredentials: true })
    } catch {
    }
  }

  const finishOnboarding = async (layout: DashboardLayout) => {
    if (!authState.user) return
    setSaving(true)
    try {
      const response = await axios.post(
        `${apiBase()}/api/v1/users/${authState.user.id}/onboarding/complete`,
        { answers, dashboardLayout: layout },
        { withCredentials: true }
      )






      authDispatch({ type: "SET_USER", payload: response.data.data.user })
    } catch {
    } finally {
      setSaving(false)
      router.push("/")
    }
  }

  const derivedLayout = deriveDashboardLayout(answers)
  const layoutInfo = DASHBOARD_LAYOUT_INFO[derivedLayout]

  const contextOptions: { value: ("personal" | "family")[]; label: string; description: string; icon: typeof User }[] = [
    { value: ["personal"], label: "Personal", description: "Manage my own money, spending, bills and goals.", icon: User },
    { value: ["family"], label: "Family / Household", description: "Manage shared household finances.", icon: Users },
    { value: ["personal", "family"], label: "Both", description: "Personal finances and a shared household.", icon: Home },
  ]

  const selectedContext = answers.context ?? []
  const selectContext = (value: ("personal" | "family")[]) => {
    setAnswers((prev) => ({ ...prev, context: value }))
  }
  const wantsPersonalQuestions = selectedContext.includes("personal")
  const wantsFamilyQuestions = selectedContext.includes("family")




  const stepAfterContext = () => (wantsPersonalQuestions ? STEP_PERSONAL : wantsFamilyQuestions ? STEP_FAMILY : STEP_PREFERENCES)
  const stepAfterPersonal = () => (wantsFamilyQuestions ? STEP_FAMILY : STEP_PREFERENCES)





  const displayStep = step === STEP_FAMILY ? STEP_PERSONAL : step === STEP_PREFERENCES ? 3 : step === STEP_DONE ? 4 : step

  const handleCreateHousehold = async () => {
    if (!newHouseholdName.trim()) return
    setCreatingHousehold(true)
    try {
      const household = await createHousehold(newHouseholdName.trim())
      setCreatedHouseholdId(household.id)
      toast({ title: "Household created", description: `"${household.name}" is ready.` })
    } catch (err) {
      toast({ title: "Couldn't create household", description: "Please try again.", variant: "destructive" })
    } finally {
      setCreatingHousehold(false)
    }
  }

  const handleInvite = async () => {
    if (!createdHouseholdId || !inviteEmail.trim()) return
    setInviting(true)
    try {
      await inviteMember(createdHouseholdId, inviteEmail.trim(), "adult_member")
      toast({ title: "Invitation sent" })
      setInviteEmail("")
    } catch (err) {
      toast({ title: "Couldn't send invitation", description: "Please try again.", variant: "destructive" })
    } finally {
      setInviting(false)
    }
  }

  return (



    <main className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-2xl space-y-6">
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            Step {displayStep} of {TOTAL_STEPS}
          </p>
          <Progress value={(displayStep / TOTAL_STEPS) * 100} className="h-1.5" />
        </div>

        {step === STEP_CONTEXT && (
          <div className={cn("space-y-6", stepTransitionClass)}>
            <div className="space-y-1 text-center">
              <h1 className="text-2xl font-bold">How will you use Finance?</h1>
              <p className="text-muted-foreground">Choose one - you can change this anytime.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {contextOptions.map((option) => {
                const Icon = option.icon
                const selected =
                  selectedContext.length === option.value.length && option.value.every((v) => selectedContext.includes(v))
                return (
                  <Card
                    key={option.label}
                    onClick={() => selectContext(option.value)}
                    className={`cursor-pointer transition-all hover:shadow-lg hover:-translate-y-1 border-2 ${
                      selected ? "border-primary bg-primary/5" : "border-transparent"
                    }`}
                  >
                    <CardContent className="p-6 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="w-10 h-10 rounded-lg bg-primary text-primary-foreground flex items-center justify-center">
                          <Icon className="w-5 h-5 text-white" />
                        </div>
                        {selected && <Check className="w-5 h-5 text-primary" />}
                      </div>
                      <div>
                        <h3 className="font-semibold">{option.label}</h3>
                        <p className="text-sm text-muted-foreground">{option.description}</p>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
            <div className="flex justify-end">
              <Button
                disabled={selectedContext.length === 0 || saving}
                onClick={async () => {
                  await saveStep({ context: selectedContext })
                  setStep(stepAfterContext())
                }}
                className="bg-primary text-primary-foreground"
              >
                Continue
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </div>
          </div>
        )}

        {}
        {step === STEP_PERSONAL && (
          <div className={cn("space-y-6", stepTransitionClass)}>
            <div className="space-y-1 text-center">
              <h1 className="text-2xl font-bold">Tell us about your finances</h1>
              <p className="text-muted-foreground">Every question here is optional - skip anything you'd rather not answer.</p>
            </div>
            <div className="space-y-5 max-h-[50vh] overflow-y-auto pr-1">
              <ChipGroup
                label="What is your main source of income?"
                options={INCOME_SOURCE_OPTIONS}
                value={answers.incomeSource}
                onChange={(v) => setAnswers((prev) => ({ ...prev, incomeSource: v as string }))}
              />
              <ChipGroup
                label="How often do you receive income?"
                options={INCOME_FREQUENCY_OPTIONS}
                value={answers.incomeFrequency}
                onChange={(v) => setAnswers((prev) => ({ ...prev, incomeFrequency: v as string }))}
              />
              <ChipGroup
                label="What do you mainly want help with?"
                options={HELP_WITH_OPTIONS}
                value={answers.helpWith ?? []}
                onChange={(v) => setAnswers((prev) => ({ ...prev, helpWith: v as string[] }))}
              />
              <ChipGroup
                label="Which areas do you spend most on?"
                options={SPENDING_FOCUS_OPTIONS}
                value={answers.spendingFocus ?? []}
                onChange={(v) => setAnswers((prev) => ({ ...prev, spendingFocus: v as string[] }))}
              />
              <ChipGroup
                label="Any financial goals in mind?"
                options={FINANCIAL_GOAL_OPTIONS}
                value={answers.financialGoals ?? []}
                onChange={(v) => setAnswers((prev) => ({ ...prev, financialGoals: v as string[] }))}
              />
              <ChipGroup
                label="How do you currently manage money?"
                options={CURRENT_BEHAVIOR_OPTIONS}
                value={answers.currentBehavior}
                onChange={(v) => setAnswers((prev) => ({ ...prev, currentBehavior: v as string }))}
              />
            </div>
            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => setStep(stepAfterPersonal())} disabled={saving}>
                Skip
              </Button>
              <Button
                disabled={saving}
                onClick={async () => {
                  await saveStep({
                    incomeSource: answers.incomeSource,
                    incomeFrequency: answers.incomeFrequency,
                    helpWith: answers.helpWith,
                    spendingFocus: answers.spendingFocus,
                    financialGoals: answers.financialGoals,
                    currentBehavior: answers.currentBehavior,
                  })
                  setStep(stepAfterPersonal())
                }}
                className="bg-primary text-primary-foreground"
              >
                Continue
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </div>
          </div>
        )}

        {}
        {step === STEP_FAMILY && (
          <div className={cn("space-y-6", stepTransitionClass)}>
            <div className="space-y-1 text-center">
              <h1 className="text-2xl font-bold">Tell us about your household</h1>
              <p className="text-muted-foreground">Every question here is optional - skip anything you'd rather not answer.</p>
            </div>
            <div className="space-y-5 max-h-[50vh] overflow-y-auto pr-1">
              <div className="space-y-2">
                <Label htmlFor="household-size">Household size</Label>
                <Input
                  id="household-size"
                  type="number"
                  min={1}
                  placeholder="e.g. 4"
                  value={answers.householdSize ?? ""}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, householdSize: e.target.value }))}
                  className="max-w-[120px]"
                />
              </div>
              <ChipGroup
                label="Who will use the household?"
                options={HOUSEHOLD_MEMBER_OPTIONS}
                value={answers.householdMembers ?? []}
                onChange={(v) => setAnswers((prev) => ({ ...prev, householdMembers: v as string[] }))}
              />
              <div className="space-y-2">
                <Label htmlFor="expense-sharing">How are expenses currently shared?</Label>
                <Input
                  id="expense-sharing"
                  placeholder="e.g. we split rent 50/50 and take turns on groceries"
                  value={answers.expenseSharing ?? ""}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, expenseSharing: e.target.value }))}
                />
              </div>
              <ChipGroup
                label="What should be shared?"
                options={SHARED_CATEGORY_OPTIONS}
                value={answers.sharedCategories ?? []}
                onChange={(v) => setAnswers((prev) => ({ ...prev, sharedCategories: v as string[] }))}
              />
              <div className="space-y-2">
                <Label htmlFor="family-goals">What are the family's main goals?</Label>
                <Input
                  id="family-goals"
                  placeholder="e.g. save for a house, pay off the car loan"
                  value={answers.familyGoals ?? ""}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, familyGoals: e.target.value }))}
                />
              </div>

              <Card>
                <CardContent className="p-4 space-y-3">
                  {householdState.households.length > 0 || createdHouseholdId ? (
                    <p className="text-sm text-muted-foreground flex items-center gap-2">
                      <Home className="w-4 h-4" />
                      You already have a household set up - manage it anytime from the Family tab.
                    </p>
                  ) : (
                    <>
                      <p className="text-sm font-medium flex items-center gap-2">
                        <Home className="w-4 h-4" />
                        Create your household now
                      </p>
                      <div className="flex gap-2">
                        <Input
                          placeholder="e.g. The Rahman Family"
                          value={newHouseholdName}
                          onChange={(e) => setNewHouseholdName(e.target.value)}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          disabled={!newHouseholdName.trim() || creatingHousehold}
                          onClick={handleCreateHousehold}
                        >
                          {creatingHousehold ? "Creating..." : "Create"}
                        </Button>
                      </div>
                    </>
                  )}
                  {createdHouseholdId && (
                    <div className="space-y-2 pt-2 border-t">
                      <p className="text-sm font-medium flex items-center gap-2">
                        <Mail className="w-4 h-4" />
                        Invite members
                      </p>
                      <div className="flex gap-2">
                        <Input
                          type="email"
                          placeholder="their@email.com"
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                        />
                        <Button type="button" variant="outline" disabled={!inviteEmail.trim() || inviting} onClick={handleInvite}>
                          {inviting ? "Sending..." : "Invite"}
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => setStep(STEP_PREFERENCES)} disabled={saving}>
                Skip
              </Button>
              <Button
                disabled={saving}
                onClick={async () => {
                  await saveStep({
                    householdSize: answers.householdSize,
                    householdMembers: answers.householdMembers,
                    expenseSharing: answers.expenseSharing,
                    sharedCategories: answers.sharedCategories,
                    familyGoals: answers.familyGoals,
                  })
                  setStep(STEP_PREFERENCES)
                }}
                className="bg-primary text-primary-foreground"
              >
                Continue
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </div>
          </div>
        )}

        {}
        {step === STEP_PREFERENCES && (
          <div className={cn("space-y-6", stepTransitionClass)}>
            <div className="space-y-1 text-center">
              <h1 className="text-2xl font-bold">A few preferences</h1>
              <p className="text-muted-foreground">Defaults are already picked for you - change anything, or skip ahead.</p>
            </div>
            <div className="space-y-5 max-h-[50vh] overflow-y-auto pr-1">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="onboarding-currency">Base currency</Label>
                  <Select value={currency} onValueChange={setCurrency}>
                    <SelectTrigger id="onboarding-currency">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CURRENCIES.map((c) => (
                        <SelectItem key={c.value} value={c.value}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="onboarding-language">Language</Label>
                  <Select value={language} onValueChange={setLanguage}>
                    <SelectTrigger id="onboarding-language">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LANGUAGE_OPTIONS.map((l) => (
                        <SelectItem key={l.value} value={l.value}>
                          {l.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="region">Country / region</Label>
                <Input
                  id="region"
                  placeholder="e.g. Bangladesh"
                  value={answers.region ?? ""}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, region: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="onboarding-date-format">Date format</Label>
                  <Select
                    value={answers.dateFormat ?? DATE_FORMAT_OPTIONS[0].value}
                    onValueChange={(v) => setAnswers((prev) => ({ ...prev, dateFormat: v }))}
                  >
                    <SelectTrigger id="onboarding-date-format">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DATE_FORMAT_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="onboarding-number-format">Number format</Label>
                  <Select
                    value={answers.numberFormat ?? NUMBER_FORMAT_OPTIONS[0].value}
                    onValueChange={(v) => setAnswers((prev) => ({ ...prev, numberFormat: v }))}
                  >
                    <SelectTrigger id="onboarding-number-format">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {NUMBER_FORMAT_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="timezone">Time zone</Label>
                  <Input
                    id="timezone"
                    value={answers.timezone ?? (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "")}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, timezone: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="onboarding-month-start">Financial month starts on</Label>
                  <Select
                    value={answers.monthStart ?? "1"}
                    onValueChange={(v) => setAnswers((prev) => ({ ...prev, monthStart: v }))}
                  >
                    <SelectTrigger id="onboarding-month-start">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MONTH_START_OPTIONS.map((day) => (
                        <SelectItem key={day} value={day}>
                          Day {day}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => setStep(STEP_DONE)} disabled={saving || savingPreferences}>
                Skip
              </Button>
              <Button
                disabled={saving || savingPreferences}
                onClick={async () => {
                  setSavingPreferences(true)
                  try {
                    if (authState.user) {
                      await axios.put(
                        `${apiBase()}/api/v1/users/${authState.user.id}`,
                        { preferences: { currency, language } },
                        { withCredentials: true }
                      )
                    }
                  } catch {
                  } finally {
                    setSavingPreferences(false)
                  }
                  await saveStep({
                    region: answers.region,
                    dateFormat: answers.dateFormat ?? DATE_FORMAT_OPTIONS[0].value,
                    numberFormat: answers.numberFormat ?? NUMBER_FORMAT_OPTIONS[0].value,
                    timezone: answers.timezone ?? (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined),
                    monthStart: answers.monthStart ?? "1",
                  })
                  setStep(STEP_DONE)
                }}
                className="bg-primary text-primary-foreground"
              >
                Continue
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </div>
          </div>
        )}

        {}
        {step === STEP_DONE && (
          <div className={cn("space-y-6 text-center", stepTransitionClass)}>
            <div className="space-y-1">
              <h1 className="text-2xl font-bold">Your dashboard is ready</h1>
              <p className="text-muted-foreground">Based on your answers, here's how we've set things up.</p>
            </div>
            <Card className="text-left">
              <CardContent className="p-6 space-y-2">
                <div className="flex items-center gap-2">
                  <Check className="w-5 h-5 text-primary" />
                  <h3 className="font-semibold">{layoutInfo.label}</h3>
                </div>
                <p className="text-sm text-muted-foreground">{layoutInfo.description}</p>
              </CardContent>
            </Card>
            <Button onClick={() => finishOnboarding(derivedLayout)} disabled={saving} className="bg-primary text-primary-foreground">
              {saving ? "Finishing..." : "Go to Dashboard"}
              <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
          </div>
        )}
      </div>
    </main>
  )
}
