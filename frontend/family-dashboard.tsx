"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import axios from "axios"
import {
  Users, Plus, Crown, Shield, UserCheck, UserMinus, Eye, Mail, Trash2, LogOut, Check, X as XIcon, Wallet, Save,
  Receipt, CalendarClock, Undo2, Ban, PiggyBank, Target, Coins, HandCoins, Repeat, FileBarChart, TrendingUp, RefreshCw,
  AlertTriangle, Lightbulb, Sparkles,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { ProactiveAlertsCard } from "@/components/family/proactive-alerts-card"
import { AppShell } from "./components/app-shell"
import { useAuth } from "./contexts/auth-context"
import { effectiveSpendAmount } from "./contexts/expense-context"
import { inCurrentMonth } from "./lib/month-filter"
import {
  useHousehold, type HouseholdRole, type HouseholdMember, type HouseholdBill, type HouseholdGoal, type HouseholdContributionMemberSummary, type HouseholdSubscription,
} from "./contexts/household-context"
import { toast } from "@/hooks/use-toast"
import { GradientStatCard } from "@/components/ui/gradient-stat-card"
import { API_BASE } from "@/lib/api-base"
import { getCurrencySymbol } from "./lib/currency"
import { currentMonth } from "./lib/dates"

const RANK: Record<HouseholdRole, number> = {
  owner: 4,
  admin: 3,
  adult_member: 2,
  limited_member: 1,
  read_only_member: 0,
}

const ASSIGNABLE_ROLES: Exclude<HouseholdRole, "owner">[] = ["admin", "adult_member", "limited_member", "read_only_member"]

const ROLE_LABELS: Record<HouseholdRole, string> = {
  owner: "Owner",
  admin: "Admin",
  adult_member: "Adult",
  limited_member: "Limited",
  read_only_member: "Read only",
}

const ROLE_ICONS: Record<HouseholdRole, any> = {
  owner: Crown,
  admin: Shield,
  adult_member: UserCheck,
  limited_member: Users,
  read_only_member: Eye,
}

const categories = [
  { value: "food", label: "Food & Dining", icon: "🍽️" },
  { value: "transport", label: "Transportation", icon: "🚗" },
  { value: "bills", label: "Bills & Utilities", icon: "📄" },
  { value: "shopping", label: "Shopping", icon: "🛍️" },
  { value: "entertainment", label: "Entertainment", icon: "🎬" },
  { value: "healthcare", label: "Healthcare", icon: "🏥" },
  { value: "education", label: "Education", icon: "📚" },
  { value: "travel", label: "Travel", icon: "✈️" },
  { value: "groceries", label: "Groceries", icon: "🛒" },
  { value: "other", label: "Other", icon: "📦" },
]

function errorMessage(err: any, fallback: string) {
  return err?.response?.data?.error?.message || fallback
}





interface HouseholdActivityEvent {
  id: string
  type: "transaction" | "bill_payment" | "subscription_payment" | "contribution"
  occurredAt: string
  actorName: string
  description: string
  amount: number
  transactionType?: "expense" | "income" | "transfer" | "refund"
}

const ACTIVITY_ICON: Record<HouseholdActivityEvent["type"], string> = {
  transaction: "💰",
  bill_payment: "🧾",
  subscription_payment: "🔁",
  contribution: "🤝",
}







function formatDateOnly(dateString: string) {
  const [year, month, day] = dateString.split("-").map(Number)
  return new Date(year, month - 1, day).toLocaleDateString()
}



function formatPeriodMonthYear(periodString: string) {
  const [year, month] = periodString.split("-").map(Number)
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })
}

export default function FamilyDashboard() {
  const { state: authState } = useAuth()
  const {
    state, myRole, loadHouseholdData, selectHousehold, createHousehold, deleteHousehold,
    refreshMembers, refreshPendingInvitations, refreshTransactions, refreshBudgets,
    setHouseholdBudgets, inviteMember, revokeInvitation, acceptInvitation, declineInvitation,
    changeMemberRole, removeMember,
    refreshBills, createBill, updateBill, deleteBill, payBill, undoBillPayment,
    refreshGoals, createGoal, updateGoal, deleteGoal, addGoalContribution, removeGoalContribution,
    refreshContributions, setContributionTarget, recordContribution, removeContribution,
    refreshSubscriptions, createSubscription, updateSubscription, deleteSubscription, paySubscription, undoSubscriptionPayment,
    refreshReport, refreshInsights,
    refreshProactiveAlerts,
  } = useHousehold()

  const currencySymbol = getCurrencySymbol(authState.user?.preferences?.currency)

  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [newHouseholdName, setNewHouseholdName] = useState("")





  const [isCreatingHousehold, setIsCreatingHousehold] = useState(false)
  const [isInviteOpen, setIsInviteOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState("")
  const [inviteRole, setInviteRole] = useState<Exclude<HouseholdRole, "owner">>("adult_member")
  const [isInviting, setIsInviting] = useState(false)
  const [respondingInvitationId, setRespondingInvitationId] = useState<string | null>(null)
  const [budgetDrafts, setBudgetDrafts] = useState<Record<string, string>>({})
  const [savingBudgets, setSavingBudgets] = useState(false)
  const [isAddBillOpen, setIsAddBillOpen] = useState(false)
  const [billName, setBillName] = useState("")
  const [billCategory, setBillCategory] = useState("bills")
  const [billAmount, setBillAmount] = useState("")
  const [billDueDay, setBillDueDay] = useState("1")
  const [isAddingBill, setIsAddingBill] = useState(false)
  const [isAddGoalOpen, setIsAddGoalOpen] = useState(false)
  const [goalName, setGoalName] = useState("")
  const [goalTargetAmount, setGoalTargetAmount] = useState("")
  const [goalTargetDate, setGoalTargetDate] = useState("")
  const [isAddingGoal, setIsAddingGoal] = useState(false)
  const [contributionDrafts, setContributionDrafts] = useState<Record<string, string>>({})
  const [targetDrafts, setTargetDrafts] = useState<Record<string, string>>({})
  const [memberContributionDrafts, setMemberContributionDrafts] = useState<Record<string, string>>({})
  const [isAddSubscriptionOpen, setIsAddSubscriptionOpen] = useState(false)
  const [subscriptionName, setSubscriptionName] = useState("")
  const [subscriptionProvider, setSubscriptionProvider] = useState("")
  const [subscriptionCategory, setSubscriptionCategory] = useState("entertainment")
  const [subscriptionAmount, setSubscriptionAmount] = useState("")
  const [subscriptionBillingCycle, setSubscriptionBillingCycle] = useState<"monthly" | "yearly">("monthly")
  const [subscriptionNextBillingDate, setSubscriptionNextBillingDate] = useState("")
  const [isAddingSubscription, setIsAddingSubscription] = useState(false)
  const [reportMonth, setReportMonth] = useState(() => currentMonth())









  const [pendingActions, setPendingActions] = useState<Set<string>>(new Set())
  const isPending = (key: string) => pendingActions.has(key)
  const beginPending = (key: string) => setPendingActions((prev) => new Set(prev).add(key))
  const endPending = (key: string) =>
    setPendingActions((prev) => {
      const next = new Set(prev)
      next.delete(key)
      return next
    })



  const [tab, setTab] = useState("overview")

  const currentHousehold = state.households.find((h) => h.id === state.currentHouseholdId) || null








  const hasAutoSelectedRef = useRef(false)
  useEffect(() => {
    if (hasAutoSelectedRef.current) return
    if (!state.currentHouseholdId && state.households.length > 0) {
      hasAutoSelectedRef.current = true
      selectHousehold(state.households[0].id)
    }
  }, [state.households, state.currentHouseholdId])

  useEffect(() => {
    if (!state.currentHouseholdId) return
    const id = state.currentHouseholdId
    refreshMembers(id).catch((err) => toast({ title: "Couldn't load members", description: errorMessage(err, ""), variant: "destructive" }))
    refreshTransactions(id).catch(() => {})
    refreshBudgets(id).catch(() => {})
    refreshBills(id).catch(() => {})
    refreshGoals(id).catch(() => {})
    refreshContributions(id).catch(() => {})
    refreshSubscriptions(id).catch(() => {})
  }, [state.currentHouseholdId])

  useEffect(() => {
    if (!state.currentHouseholdId) return
    refreshReport(state.currentHouseholdId, `${reportMonth}-01`).catch(() => {})
    refreshInsights(state.currentHouseholdId, `${reportMonth}-01`).catch(() => {})
    refreshProactiveAlerts(state.currentHouseholdId, "open").catch(() => {})
  }, [state.currentHouseholdId, reportMonth])






  const [activity, setActivity] = useState<HouseholdActivityEvent[]>([])
  const [activityError, setActivityError] = useState(false)
  useEffect(() => {
    if (!state.currentHouseholdId) return
    const base = API_BASE
    setActivityError(false)
    axios
      .get(`${base}/api/v1/households/${state.currentHouseholdId}/activity`, { withCredentials: true })
      .then((res) => setActivity(res.data.data))
      .catch((err) => {
        console.error("Error loading household activity:", err)
        setActivityError(true)
      })
  }, [state.currentHouseholdId])

  useEffect(() => {
    setBudgetDrafts(
      Object.fromEntries(Object.entries(state.budgets).map(([k, v]) => [k, String(v)]))
    )
  }, [state.budgets])

  useEffect(() => {
    if (!state.contributionSummary) return
    setTargetDrafts(
      Object.fromEntries(state.contributionSummary.members.map((m) => [m.userId, String(m.target)]))
    )
  }, [state.contributionSummary])

  const canManageMembers = myRole ? RANK[myRole] >= RANK.admin : false
  const canWriteBudgets = myRole ? RANK[myRole] >= RANK.adult_member : false
  const canManageBills = myRole ? RANK[myRole] >= RANK.adult_member : false
  const canPayBills = myRole ? RANK[myRole] > RANK.read_only_member : false
  const canManageGoals = myRole ? RANK[myRole] >= RANK.adult_member : false
  const canContribute = myRole ? RANK[myRole] > RANK.read_only_member : false
  const canManageContributions = myRole ? RANK[myRole] >= RANK.adult_member : false
  const canManageSubscriptions = myRole ? RANK[myRole] >= RANK.adult_member : false
  const canPaySubscriptions = myRole ? RANK[myRole] > RANK.read_only_member : false
  const isOwner = myRole === "owner"

  useEffect(() => {
    if (canManageMembers && state.currentHouseholdId) {
      refreshPendingInvitations(state.currentHouseholdId).catch(() => {})
    }
  }, [canManageMembers, state.currentHouseholdId])

  // Budgets and the headline total are monthly, so only this month's transactions count toward them.
  const monthTransactions = useMemo(() => inCurrentMonth(state.transactions), [state.transactions])

  const spentByCategory = useMemo(() => {
    const totals: Record<string, number> = {}
    for (const t of monthTransactions) {
      totals[t.category] = (totals[t.category] || 0) + effectiveSpendAmount(t)
    }
    return totals
  }, [monthTransactions])

  const totalShared = useMemo(() => monthTransactions.reduce((sum, t) => sum + effectiveSpendAmount(t), 0), [monthTransactions])

  const handleCreateHousehold = async () => {
    if (!newHouseholdName.trim() || isCreatingHousehold) return
    setIsCreatingHousehold(true)
    try {
      const household = await createHousehold(newHouseholdName.trim())
      setNewHouseholdName("")
      setIsCreateOpen(false)
      selectHousehold(household.id)
      toast({ title: "Household created", description: `"${household.name}" is ready.` })
    } catch (err) {
      toast({ title: "Couldn't create household", description: errorMessage(err, "Please try again."), variant: "destructive" })
    } finally {
      setIsCreatingHousehold(false)
    }
  }

  const handleInvite = async () => {
    if (!state.currentHouseholdId || !inviteEmail.trim() || isInviting) return
    setIsInviting(true)
    try {
      await inviteMember(state.currentHouseholdId, inviteEmail.trim(), inviteRole)
      toast({ title: "Invitation sent", description: `${inviteEmail} was invited as ${ROLE_LABELS[inviteRole]}.` })
      setInviteEmail("")
      setInviteRole("adult_member")
      setIsInviteOpen(false)
    } catch (err) {
      toast({ title: "Couldn't send invitation", description: errorMessage(err, "Please try again."), variant: "destructive" })
    } finally {
      setIsInviting(false)
    }
  }

  const handleAccept = async (invitationId: string) => {
    if (respondingInvitationId) return
    setRespondingInvitationId(invitationId)
    try {
      await acceptInvitation(invitationId)
      toast({ title: "Invitation accepted" })
    } catch (err) {
      toast({ title: "Couldn't accept invitation", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      setRespondingInvitationId(null)
    }
  }

  const handleDecline = async (invitationId: string) => {
    if (respondingInvitationId) return
    setRespondingInvitationId(invitationId)
    try {
      await declineInvitation(invitationId)
    } catch (err) {
      toast({ title: "Couldn't decline invitation", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      setRespondingInvitationId(null)
    }
  }

  const handleRoleChange = async (member: HouseholdMember, role: string) => {
    if (!state.currentHouseholdId) return
    const key = `member:role:${member.userId}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await changeMemberRole(state.currentHouseholdId, member.userId, role as Exclude<HouseholdRole, "owner">)
      toast({ title: "Role updated" })
    } catch (err) {
      toast({ title: "Couldn't update role", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleRemoveMember = async (member: HouseholdMember) => {
    if (!state.currentHouseholdId) return
    const key = `member:remove:${member.userId}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await removeMember(state.currentHouseholdId, member.userId)
      toast({ title: member.userId === authState.user?.id ? "You left the household" : "Member removed" })
    } catch (err) {
      toast({ title: "Couldn't remove member", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleDeleteHousehold = async () => {
    if (!state.currentHouseholdId) return
    const key = "household:delete"
    if (isPending(key)) return
    beginPending(key)
    try {
      await deleteHousehold(state.currentHouseholdId)
      toast({ title: "Household deleted" })
    } catch (err) {
      toast({ title: "Couldn't delete household", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleSaveBudgets = async () => {
    if (!state.currentHouseholdId) return
    setSavingBudgets(true)
    try {
      const payload = Object.fromEntries(
        Object.entries(budgetDrafts).map(([k, v]) => [k, Number.parseFloat(v) || 0])
      )
      await setHouseholdBudgets(state.currentHouseholdId, payload)
      toast({ title: "Family budgets saved" })
    } catch (err) {
      toast({ title: "Couldn't save budgets", description: errorMessage(err, "Check the values and try again."), variant: "destructive" })
    } finally {
      setSavingBudgets(false)
    }
  }

  const handleAddBill = async () => {
    if (!state.currentHouseholdId || !billName.trim() || !billAmount || isAddingBill) return
    setIsAddingBill(true)
    try {
      await createBill(state.currentHouseholdId, {
        name: billName.trim(),
        category: billCategory,
        amount: Number.parseFloat(billAmount) || 0,
        dueDay: Number.parseInt(billDueDay, 10) || 1,
      })
      toast({ title: "Bill added", description: `${billName} was added.` })
      setBillName("")
      setBillAmount("")
      setBillDueDay("1")
      setIsAddBillOpen(false)
    } catch (err) {
      toast({ title: "Couldn't add bill", description: errorMessage(err, "Please try again."), variant: "destructive" })
    } finally {
      setIsAddingBill(false)
    }
  }

  const handlePayBill = async (bill: HouseholdBill) => {
    if (!state.currentHouseholdId) return
    const key = `bill:pay:${bill.id}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await payBill(state.currentHouseholdId, bill.id)
      toast({ title: "Marked as paid", description: `${bill.name} for this month.` })
    } catch (err) {
      toast({ title: "Couldn't mark as paid", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleUndoBillPayment = async (bill: HouseholdBill) => {
    if (!state.currentHouseholdId) return
    const key = `bill:pay:${bill.id}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await undoBillPayment(state.currentHouseholdId, bill.id)
      toast({ title: "Payment undone", description: `${bill.name} is unpaid again for this month.` })
    } catch (err) {
      toast({ title: "Couldn't undo payment", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleToggleBillActive = async (bill: HouseholdBill) => {
    if (!state.currentHouseholdId) return
    const key = `bill:toggle:${bill.id}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await updateBill(state.currentHouseholdId, bill.id, { isActive: !bill.isActive })
    } catch (err) {
      toast({ title: "Couldn't update bill", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleDeleteBill = async (bill: HouseholdBill) => {
    if (!state.currentHouseholdId) return
    const key = `bill:delete:${bill.id}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await deleteBill(state.currentHouseholdId, bill.id)
      toast({ title: "Bill deleted" })
    } catch (err) {
      toast({ title: "Couldn't delete bill", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleAddGoal = async () => {
    if (!state.currentHouseholdId || !goalName.trim() || !goalTargetAmount || isAddingGoal) return
    setIsAddingGoal(true)
    try {
      await createGoal(state.currentHouseholdId, {
        name: goalName.trim(),
        targetAmount: Number.parseFloat(goalTargetAmount) || 0,
        targetDate: goalTargetDate || null,
      })
      toast({ title: "Goal added", description: `${goalName} was added.` })
      setGoalName("")
      setGoalTargetAmount("")
      setGoalTargetDate("")
      setIsAddGoalOpen(false)
    } catch (err) {
      toast({ title: "Couldn't add goal", description: errorMessage(err, "Please try again."), variant: "destructive" })
    } finally {
      setIsAddingGoal(false)
    }
  }

  const handleContribute = async (goal: HouseholdGoal) => {
    if (!state.currentHouseholdId) return
    const raw = contributionDrafts[goal.id]
    const amount = Number.parseFloat(raw || "")
    if (!amount || amount <= 0) return
    const key = `goal:contribute:${goal.id}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await addGoalContribution(state.currentHouseholdId, goal.id, amount)
      toast({ title: "Contribution added", description: `${currencySymbol}${amount.toLocaleString()} toward ${goal.name}.` })
      setContributionDrafts((prev) => ({ ...prev, [goal.id]: "" }))
    } catch (err) {
      toast({ title: "Couldn't add contribution", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleRemoveContribution = async (goal: HouseholdGoal, contributionId: string) => {
    if (!state.currentHouseholdId) return
    const key = `goal:contribution:remove:${contributionId}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await removeGoalContribution(state.currentHouseholdId, goal.id, contributionId)
      toast({ title: "Contribution removed" })
    } catch (err) {
      toast({ title: "Couldn't remove contribution", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleToggleGoalActive = async (goal: HouseholdGoal) => {
    if (!state.currentHouseholdId) return
    const key = `goal:toggle:${goal.id}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await updateGoal(state.currentHouseholdId, goal.id, { isActive: !goal.isActive })
    } catch (err) {
      toast({ title: "Couldn't update goal", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleDeleteGoal = async (goal: HouseholdGoal) => {
    if (!state.currentHouseholdId) return
    const key = `goal:delete:${goal.id}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await deleteGoal(state.currentHouseholdId, goal.id)
      toast({ title: "Goal deleted" })
    } catch (err) {
      toast({ title: "Couldn't delete goal", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleSetTarget = async (member: HouseholdContributionMemberSummary) => {
    if (!state.currentHouseholdId) return
    const amount = Number.parseFloat(targetDrafts[member.userId] || "")
    if (Number.isNaN(amount) || amount < 0) return
    const key = `member:target:${member.userId}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await setContributionTarget(state.currentHouseholdId, member.userId, amount)
      toast({ title: "Target set", description: `${member.name || "Member"}'s monthly target updated.` })
    } catch (err) {
      toast({ title: "Couldn't set target", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleRecordContribution = async (member: HouseholdContributionMemberSummary) => {
    if (!state.currentHouseholdId) return
    const amount = Number.parseFloat(memberContributionDrafts[member.userId] || "")
    if (!amount || amount <= 0) return
    const key = `member:contribute:${member.userId}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await recordContribution(state.currentHouseholdId, { userId: member.userId, amount })
      toast({ title: "Contribution recorded", description: `${currencySymbol}${amount.toLocaleString()} from ${member.name || "member"}.` })
      setMemberContributionDrafts((prev) => ({ ...prev, [member.userId]: "" }))
    } catch (err) {
      toast({ title: "Couldn't record contribution", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleRemoveMemberContribution = async (contributionId: string) => {
    if (!state.currentHouseholdId) return
    const key = `member:contribution:remove:${contributionId}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await removeContribution(state.currentHouseholdId, contributionId)
      toast({ title: "Contribution removed" })
    } catch (err) {
      toast({ title: "Couldn't remove contribution", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleAddSubscription = async () => {
    if (!state.currentHouseholdId || !subscriptionName.trim() || !subscriptionAmount || !subscriptionNextBillingDate || isAddingSubscription) return
    setIsAddingSubscription(true)
    try {
      await createSubscription(state.currentHouseholdId, {
        name: subscriptionName.trim(),
        provider: subscriptionProvider.trim() || undefined,
        category: subscriptionCategory,
        amount: Number.parseFloat(subscriptionAmount) || 0,
        billingCycle: subscriptionBillingCycle,
        nextBillingDate: subscriptionNextBillingDate,
      })
      toast({ title: "Subscription added", description: `${subscriptionName} was added.` })
      setSubscriptionName("")
      setSubscriptionProvider("")
      setSubscriptionAmount("")
      setSubscriptionBillingCycle("monthly")
      setSubscriptionNextBillingDate("")
      setIsAddSubscriptionOpen(false)
    } catch (err) {
      toast({ title: "Couldn't add subscription", description: errorMessage(err, "Please try again."), variant: "destructive" })
    } finally {
      setIsAddingSubscription(false)
    }
  }

  const handlePaySubscription = async (subscription: HouseholdSubscription) => {
    if (!state.currentHouseholdId) return
    const key = `subscription:pay:${subscription.id}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await paySubscription(state.currentHouseholdId, subscription.id)
      toast({ title: "Marked as paid", description: `${subscription.name} for this cycle.` })
    } catch (err) {
      toast({ title: "Couldn't mark as paid", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleUndoSubscriptionPayment = async (subscription: HouseholdSubscription) => {
    if (!state.currentHouseholdId) return
    const key = `subscription:pay:${subscription.id}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await undoSubscriptionPayment(state.currentHouseholdId, subscription.id)
      toast({ title: "Payment undone", description: `${subscription.name} is unpaid again for this cycle.` })
    } catch (err) {
      toast({ title: "Couldn't undo payment", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleToggleSubscriptionActive = async (subscription: HouseholdSubscription) => {
    if (!state.currentHouseholdId) return
    const key = `subscription:toggle:${subscription.id}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await updateSubscription(state.currentHouseholdId, subscription.id, { isActive: !subscription.isActive })
    } catch (err) {
      toast({ title: "Couldn't update subscription", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }

  const handleDeleteSubscription = async (subscription: HouseholdSubscription) => {
    if (!state.currentHouseholdId) return
    const key = `subscription:delete:${subscription.id}`
    if (isPending(key)) return
    beginPending(key)
    try {
      await deleteSubscription(state.currentHouseholdId, subscription.id)
      toast({ title: "Subscription deleted" })
    } catch (err) {
      toast({ title: "Couldn't delete subscription", description: errorMessage(err, ""), variant: "destructive" })
    } finally {
      endPending(key)
    }
  }





  const handleRefreshReport = async () => {
    if (!state.currentHouseholdId) return
    try {
      await refreshReport(state.currentHouseholdId, `${reportMonth}-01`)
    } catch (err) {
      toast({ title: "Couldn't refresh report", description: errorMessage(err, ""), variant: "destructive" })
    }
  }




  const handleRefreshInsights = async () => {
    if (!state.currentHouseholdId) return
    try {
      await refreshInsights(state.currentHouseholdId, `${reportMonth}-01`)
    } catch (err) {
      toast({ title: "Couldn't refresh insights", description: errorMessage(err, ""), variant: "destructive" })
    }
  }




  const insightIcon = (type: string, colorClass: string) => {
    const Icon = type === "alert" ? AlertTriangle : type === "suggestion" ? Lightbulb : Sparkles
    return <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${colorClass}`} />
  }

  return (
    <AppShell
      topBarExtra={
        <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
          <DialogTrigger asChild>
            <Button className="bg-primary hover:bg-primary/90">
              <Plus className="w-4 h-4 mr-2" />
              New Household
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create a household</DialogTitle>
              <DialogDescription>Give your family a name to start sharing transactions and budgets.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="household-name">Household name</Label>
              <Input
                id="household-name"
                value={newHouseholdName}
                onChange={(e) => setNewHouseholdName(e.target.value)}
                placeholder="The Rahman Family"
              />
            </div>
            <DialogFooter>
              <Button onClick={handleCreateHousehold} disabled={!newHouseholdName.trim() || isCreatingHousehold}>Create</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      }
    >
      <div className="p-4 lg:p-6 space-y-6">
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-foreground">Family Dashboard</h2>
          <p className="hidden sm:block text-muted-foreground">Shared transactions and budgets across your household</p>
        </div>

        {}
        {state.myInvitations.length > 0 && (
          <GlassCard className="border-primary/30 bg-primary/10 dark:bg-primary/10 dark:border-primary/30">
            <CardHeader>
              <CardTitle className="text-primary dark:text-primary">Invitations waiting for you</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {state.myInvitations.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between p-3 bg-background rounded-lg border">
                  <div>
                    <p className="font-medium text-sm">{inv.householdName}</p>
                    <p className="text-xs text-muted-foreground">Invited as {ROLE_LABELS[inv.role]}</p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => handleAccept(inv.id)} disabled={respondingInvitationId === inv.id}>
                      <Check className="w-4 h-4 mr-1" /> Accept
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => handleDecline(inv.id)} disabled={respondingInvitationId === inv.id}>
                      <XIcon className="w-4 h-4 mr-1" /> Decline
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </GlassCard>
        )}

        {}
        {state.loadError ? (
          <GlassCard>
            <CardContent className="p-12 text-center space-y-4">
              <AlertTriangle className="w-12 h-12 text-destructive mx-auto" />
              <div>
                <h3 className="font-semibold text-lg">Couldn&apos;t load your household data</h3>
                <p className="text-muted-foreground text-sm">{state.loadError}</p>
              </div>
              <Button onClick={() => loadHouseholdData()} variant="outline">
                Try Again
              </Button>
            </CardContent>
          </GlassCard>
        ) : state.households.length === 0 ? (
          <GlassCard>
            <CardContent className="p-12 text-center space-y-4">
              <Users className="w-12 h-12 text-muted-foreground mx-auto" />
              <div>
                <h3 className="font-semibold text-lg">No households yet</h3>
                <p className="text-muted-foreground text-sm">Create one to start sharing expenses and budgets with your family.</p>
              </div>
              <Button onClick={() => setIsCreateOpen(true)} className="bg-primary">
                <Plus className="w-4 h-4 mr-2" /> Create your first household
              </Button>
            </CardContent>
          </GlassCard>
        ) : (
          <>
            {}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Select value={state.currentHouseholdId ?? undefined} onValueChange={selectHousehold}>
                  <SelectTrigger className="w-[220px]" aria-label="Select a household">
                    <SelectValue placeholder="Select a household" />
                  </SelectTrigger>
                  <SelectContent>
                    {state.households.map((h) => (
                      <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {myRole && (
                  <Badge variant="secondary" className="flex items-center gap-1">
                    {(() => { const Icon = ROLE_ICONS[myRole]; return <Icon className="w-3 h-3" /> })()}
                    {ROLE_LABELS[myRole]}
                  </Badge>
                )}
              </div>
              {currentHousehold && (
                isOwner ? (
                  <Button variant="destructive" size="sm" onClick={handleDeleteHousehold} disabled={isPending("household:delete")}>
                    <Trash2 className="w-4 h-4 mr-2" /> Delete household
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => authState.user && handleRemoveMember({ userId: authState.user.id } as HouseholdMember)}
                    disabled={!!authState.user && isPending(`member:remove:${authState.user.id}`)}
                  >
                    <LogOut className="w-4 h-4 mr-2" /> Leave household
                  </Button>
                )
              )}
            </div>

            {currentHousehold && (
              <Tabs value={tab} onValueChange={setTab} className="space-y-6">
                <TabsList>
                  <TabsTrigger value="overview">Overview</TabsTrigger>
                  <TabsTrigger value="activity">Activity</TabsTrigger>
                  <TabsTrigger value="members">Members</TabsTrigger>
                  <TabsTrigger value="more">More</TabsTrigger>
                </TabsList>

                {}
                <TabsContent value="overview" className="space-y-6">
                {}
                {}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <GradientStatCard
                    label="Shared Spending (this month)"
                    tone="blue"
                    icon={Wallet}
                    reveal
                    countUp={{ value: totalShared, format: (n) => currencySymbol + Math.round(n).toLocaleString() }}
                    subtitle={`${monthTransactions.length} shared transaction${monthTransactions.length === 1 ? "" : "s"} this month`}
                  />
                  <GradientStatCard
                    label="Family Budget"
                    tone="orange"
                    icon={Users}
                    reveal
                    countUp={{ value: state.totalBudget, format: (n) => currencySymbol + Math.round(n).toLocaleString() }}
                    subtitle="Monthly limit across categories"
                  />
                  <GradientStatCard
                    label="Members"
                    tone="teal"
                    icon={UserCheck}
                    reveal
                    countUp={{ value: state.members.length }}
                    subtitle="In this household"
                  />
                </div>

                {}
                <GlassCard>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                          <FileBarChart className="w-3.5 h-3.5" />
                        </span>
                        Household Report
                      </CardTitle>
                      <CardDescription>Spending, budgets, bills, savings, and contributions for one month at a glance</CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Input
                        type="month"
                        className="w-40 h-9"
                        value={reportMonth}
                        onChange={(e) => setReportMonth(e.target.value)}
                      />
                      <Button variant="outline" size="icon" className="h-9 w-9" onClick={handleRefreshReport} title="Refresh report">
                        <RefreshCw className="w-4 h-4" />
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {!state.report ? (
                      <p className="text-sm text-muted-foreground text-center py-8">Loading report...</p>
                    ) : (
                      <div className="space-y-6">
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
                          <div>
                            <h4 className="text-sm font-medium mb-2 flex items-center gap-1">
                              <TrendingUp className="w-4 h-4" /> Spending by category
                            </h4>
                            <div className="space-y-1">
                              {state.report.householdSpending.byCategory.map((c) => {
                                const cat = categories.find((cc) => cc.value === c.category)
                                return (
                                  <div key={c.category} className="flex items-center justify-between text-sm p-2 bg-muted rounded">
                                    <span>{cat?.icon} {cat?.label || c.category}</span>
                                    <span className="font-medium">{currencySymbol}{c.amount.toLocaleString()}</span>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )}

                        <div className="text-sm text-muted-foreground">
                          Contribution completion this month: {currencySymbol}{state.report.contributionAnalysis.householdActual.toLocaleString()} of {currencySymbol}{state.report.contributionAnalysis.householdTarget.toLocaleString()} planned
                        </div>
                      </div>
                    )}
                  </CardContent>
                </GlassCard>

                {}
                <GlassCard>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                          <Sparkles className="w-3.5 h-3.5" />
                        </span>
                        Family Alerts
                      </CardTitle>
                      <CardDescription>Rule-based insights for the same month as the report above - budgets, bills, spending, goals, and contributions</CardDescription>
                    </div>
                    <Button variant="outline" size="icon" className="h-9 w-9" onClick={handleRefreshInsights} title="Refresh insights">
                      <RefreshCw className="w-4 h-4" />
                    </Button>
                  </CardHeader>
                  <CardContent>
                    {!state.insights ? (
                      <p className="text-sm text-muted-foreground text-center py-8">Loading insights...</p>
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

                <ProactiveAlertsCard />
                </TabsContent>

                {}
                <TabsContent value="members" className="space-y-6">
                {}
                <GlassCard>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                          <Users className="w-3.5 h-3.5" />
                        </span>
                        Members
                      </CardTitle>
                      <CardDescription>Who's in {currentHousehold.name}</CardDescription>
                    </div>
                    {canManageMembers && (
                      <Dialog open={isInviteOpen} onOpenChange={setIsInviteOpen}>
                        <DialogTrigger asChild>
                          <Button size="sm" variant="outline">
                            <Mail className="w-4 h-4 mr-2" /> Invite
                          </Button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Invite a member</DialogTitle>
                            <DialogDescription>They'll get an in-app notification if they already have an account.</DialogDescription>
                          </DialogHeader>
                          <div className="space-y-3">
                            <div className="space-y-2">
                              <Label htmlFor="invite-email">Email</Label>
                              <Input id="invite-email" type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="family@example.com" />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="invite-role">Role</Label>
                              <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as any)}>
                                <SelectTrigger id="invite-role"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  {ASSIGNABLE_ROLES.map((r) => (
                                    <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          <DialogFooter>
                            <Button onClick={handleInvite} disabled={!inviteEmail.trim() || isInviting}>Send invitation</Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {state.members.map((member) => {
                      const RoleIcon = ROLE_ICONS[member.role]
                      const isMe = member.userId === authState.user?.id
                      const canEditThisMember = canManageMembers && member.role !== "owner" && !isMe
                      return (
                        <div key={member.id} className="flex items-center justify-between p-3 bg-muted rounded-lg transition-colors hover:bg-accent">
                          <div className="flex items-center gap-3">
                            <Avatar className="h-9 w-9">
                              <AvatarImage src={member.avatar || "/placeholder.svg"} alt={member.name} />
                              <AvatarFallback>{member.name?.charAt(0) || "?"}</AvatarFallback>
                            </Avatar>
                            <div>
                              <p className="text-sm font-medium">{member.name || member.email}{isMe && " (you)"}</p>
                              <p className="text-xs text-muted-foreground">{member.email}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {canEditThisMember ? (
                              <Select value={member.role} onValueChange={(v) => handleRoleChange(member, v)} disabled={isPending(`member:role:${member.userId}`)}>
                                <SelectTrigger className="w-[140px] h-8" aria-label={`Change role for ${member.name || member.email}`}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {ASSIGNABLE_ROLES.map((r) => (
                                    <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : (
                              <Badge variant="secondary" className="flex items-center gap-1">
                                <RoleIcon className="w-3 h-3" /> {ROLE_LABELS[member.role]}
                              </Badge>
                            )}
                            {canEditThisMember && (
                              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleRemoveMember(member)} disabled={isPending(`member:remove:${member.userId}`)} title="Remove member" aria-label="Remove member">
                                <UserMinus className="w-4 h-4 text-red-500" />
                              </Button>
                            )}
                          </div>
                        </div>
                      )
                    })}

                    {canManageMembers && state.pendingInvitations.length > 0 && (
                      <div className="pt-3 border-t space-y-2">
                        <p className="text-xs font-medium text-muted-foreground">Pending invitations</p>
                        {state.pendingInvitations.map((inv) => (
                          <div key={inv.id} className="flex items-center justify-between p-2 bg-muted/50 rounded-lg text-sm">
                            <span>{inv.invitedEmail} • {ROLE_LABELS[inv.role]}</span>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => state.currentHouseholdId && revokeInvitation(state.currentHouseholdId, inv.id)}
                            >
                              Revoke
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </GlassCard>

                {}
                <GlassCard>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                        <HandCoins className="w-3.5 h-3.5" />
                      </span>
                      Family Contributions
                    </CardTitle>
                    <CardDescription>
                      Planned vs. actual for {state.contributionSummary ? formatPeriodMonthYear(state.contributionSummary.period) : "this month"}
                      {state.contributionSummary && ` • ${currencySymbol}${state.contributionSummary.householdActual.toLocaleString()} of ${currencySymbol}${state.contributionSummary.householdTarget.toLocaleString()} household target`}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {!state.contributionSummary || state.contributionSummary.members.length === 0 ? (
                      <p className="text-sm text-muted-foreground text-center py-8">No members to track yet.</p>
                    ) : (
                      <div className="space-y-4">
                        {state.contributionSummary.members.map((member) => {
                          const isMe = member.userId === authState.user?.id
                          const canRecordForThisMember = isMe ? canContribute : canManageContributions
                          const canRemoveFrom = (contributedBy: string) => canManageContributions || contributedBy === authState.user?.id
                          return (
                            <div key={member.userId} className="p-4 rounded-lg bg-muted space-y-3">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <Avatar className="h-8 w-8">
                                    <AvatarImage src={member.avatar || "/placeholder.svg"} alt={member.name} />
                                    <AvatarFallback>{member.name?.charAt(0) || "?"}</AvatarFallback>
                                  </Avatar>
                                  <div>
                                    <div className="text-sm font-medium">{member.name || member.email}{isMe && " (you)"}</div>
                                    <p className="text-xs text-muted-foreground">{ROLE_LABELS[member.role]}</p>
                                  </div>
                                </div>
                                {canManageContributions ? (
                                  <div className="flex items-center gap-2">
                                    <div className="relative w-28">
                                      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-500 text-xs">{currencySymbol}</span>
                                      <Input
                                        type="number"
                                        className="pl-6 h-8 text-xs"
                                        value={targetDrafts[member.userId] ?? ""}
                                        onChange={(e) => setTargetDrafts((prev) => ({ ...prev, [member.userId]: e.target.value }))}
                                      />
                                    </div>
                                    <Button size="sm" variant="outline" onClick={() => handleSetTarget(member)} disabled={isPending(`member:target:${member.userId}`)}>
                                      <Target className="w-3 h-3 mr-1" /> Set
                                    </Button>
                                  </div>
                                ) : (
                                  <span className="text-xs text-muted-foreground">Target: {member.target > 0 ? `${currencySymbol}${member.target.toLocaleString()}` : "not set"}</span>
                                )}
                              </div>

                              <div className="space-y-1">
                                <div className="flex justify-between text-sm">
                                  <span>{currencySymbol}{member.actual.toLocaleString()} of {currencySymbol}{member.target.toLocaleString()}</span>
                                  <span className="text-muted-foreground">{member.percentComplete}%</span>
                                </div>
                                <div className="h-2 w-full bg-background/60">
                                  <div
                                    className={`h-2 ${member.percentComplete >= 100 ? "bg-success" : "bg-primary"}`}
                                    style={{ width: `${Math.min(100, member.percentComplete)}%` }}
                                  />
                                </div>
                              </div>

                              {canRecordForThisMember && (
                                <div className="flex items-center gap-2">
                                  <div className="relative flex-1">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">{currencySymbol}</span>
                                    <Input
                                      type="number"
                                      className="pl-8 h-8"
                                      placeholder="Amount"
                                      value={memberContributionDrafts[member.userId] ?? ""}
                                      onChange={(e) => setMemberContributionDrafts((prev) => ({ ...prev, [member.userId]: e.target.value }))}
                                    />
                                  </div>
                                  <Button size="sm" onClick={() => handleRecordContribution(member)} disabled={isPending(`member:contribute:${member.userId}`)}>
                                    <HandCoins className="w-4 h-4 mr-1" /> Record
                                  </Button>
                                </div>
                              )}

                              {member.contributions.length > 0 && (
                                <div className="space-y-1 pt-1 border-t">
                                  {member.contributions.slice(0, 5).map((c) => (
                                    <div key={c.id} className="flex items-center justify-between text-xs text-muted-foreground">
                                      <span>{currencySymbol}{c.amount.toLocaleString()} • {new Date(c.createdAt).toLocaleDateString()}</span>
                                      {canRemoveFrom(c.recordedBy) && (
                                        <Button variant="ghost" size="sm" className="h-6 px-2" onClick={() => handleRemoveMemberContribution(c.id)} disabled={isPending(`member:contribution:remove:${c.id}`)}>
                                          <XIcon className="w-3 h-3" />
                                        </Button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </CardContent>
                </GlassCard>
                </TabsContent>

                {}
                <TabsContent value="more" className="space-y-6">
                {}
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                          <Target className="w-3.5 h-3.5" />
                        </span>
                        Family Budgets
                      </CardTitle>
                      <CardDescription>Monthly limits shared by everyone in the household</CardDescription>
                    </div>
                    {canWriteBudgets && (
                      <Button size="sm" onClick={handleSaveBudgets} disabled={savingBudgets}>
                        <Save className="w-4 h-4 mr-2" /> Save
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {categories.map((cat) => {
                        const spent = spentByCategory[cat.value] || 0
                        const budget = state.budgets[cat.value] || 0
                        const percent = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0
                        const barColor = budget > 0 && spent > budget ? "bg-danger" : percent > 80 ? "bg-warning" : "bg-success"
                        return (
                          <div key={cat.value} className="p-3 bg-muted rounded-lg space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-medium flex items-center gap-1">
                                <span>{cat.icon}</span> {cat.label}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {currencySymbol}{spent.toLocaleString()} spent
                              </span>
                            </div>
                            {canWriteBudgets ? (
                              <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">{currencySymbol}</span>
                                <Input
                                  type="number"
                                  className="pl-8 h-8"
                                  value={budgetDrafts[cat.value] ?? ""}
                                  onChange={(e) => setBudgetDrafts((prev) => ({ ...prev, [cat.value]: e.target.value }))}
                                />
                              </div>
                            ) : (
                              <div className="text-sm text-muted-foreground">
                                Limit: {budget > 0 ? `${currencySymbol}${budget.toLocaleString()}` : "not set"}
                              </div>
                            )}
                            <div className="h-1.5 w-full bg-background/60">
                              <div className={`h-1.5 ${barColor}`} style={{ width: `${percent}%` }} />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </CardContent>
                </Card>

                {}
                <GlassCard>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                          <Receipt className="w-3.5 h-3.5" />
                        </span>
                        Shared Bills
                      </CardTitle>
                      <CardDescription>Recurring bills tracked by the household, month by month</CardDescription>
                    </div>
                    {canManageBills && (
                      <Dialog open={isAddBillOpen} onOpenChange={setIsAddBillOpen}>
                        <DialogTrigger asChild>
                          <Button size="sm" variant="outline">
                            <Plus className="w-4 h-4 mr-2" /> Add Bill
                          </Button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Add a recurring bill</DialogTitle>
                            <DialogDescription>Track a monthly obligation like rent or utilities across the household.</DialogDescription>
                          </DialogHeader>
                          <div className="space-y-3">
                            <div className="space-y-2">
                              <Label htmlFor="bill-name">Name</Label>
                              <Input id="bill-name" value={billName} onChange={(e) => setBillName(e.target.value)} placeholder="Rent" />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="bill-category">Category</Label>
                              <Select value={billCategory} onValueChange={setBillCategory}>
                                <SelectTrigger id="bill-category"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  {categories.map((cat) => (
                                    <SelectItem key={cat.value} value={cat.value}>{cat.icon} {cat.label}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <div className="space-y-2">
                                <Label htmlFor="bill-amount">Amount</Label>
                                <Input id="bill-amount" type="number" value={billAmount} onChange={(e) => setBillAmount(e.target.value)} placeholder="1200" />
                              </div>
                              <div className="space-y-2">
                                <Label htmlFor="bill-due-day">Due day</Label>
                                <Input id="bill-due-day" type="number" min={1} max={31} value={billDueDay} onChange={(e) => setBillDueDay(e.target.value)} />
                              </div>
                            </div>
                          </div>
                          <DialogFooter>
                            <Button onClick={handleAddBill} disabled={!billName.trim() || !billAmount || isAddingBill}>Add bill</Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    )}
                  </CardHeader>
                  <CardContent>
                    {state.bills.length === 0 ? (
                      <p className="text-sm text-muted-foreground text-center py-8">
                        No shared bills yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {state.bills.map((bill) => {
                          const cat = categories.find((c) => c.value === bill.category)
                          return (
                            <div key={bill.id} className={`flex items-center justify-between p-3 rounded-lg transition-colors hover:bg-accent ${bill.isActive ? "bg-muted" : "bg-muted/40 opacity-60"}`}>
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 bg-background flex items-center justify-center text-lg">
                                  {cat?.icon || <Receipt className="w-4 h-4" />}
                                </div>
                                <div>
                                  <div className="text-sm font-medium flex items-center gap-2">
                                    {bill.name}
                                    {!bill.isActive && <Badge variant="secondary" className="text-[10px]">Inactive</Badge>}
                                  </div>
                                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                                    <CalendarClock className="w-3 h-3" /> Due day {bill.dueDay} • {currencySymbol}{bill.amount.toLocaleString()}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <Badge variant={bill.paidThisPeriod ? "secondary" : "outline"} className={bill.paidThisPeriod ? "text-success border-success/30" : ""}>
                                  {bill.paidThisPeriod ? "Paid this month" : "Unpaid"}
                                </Badge>
                                {canPayBills && !bill.paidThisPeriod && (
                                  <Button size="sm" onClick={() => handlePayBill(bill)} disabled={isPending(`bill:pay:${bill.id}`)}>
                                    <Check className="w-4 h-4 mr-1" /> Mark paid
                                  </Button>
                                )}
                                {bill.paidThisPeriod && (canManageBills || bill.currentPayment?.paidBy === authState.user?.id) && (
                                  <Button variant="ghost" size="sm" onClick={() => handleUndoBillPayment(bill)} disabled={isPending(`bill:pay:${bill.id}`)}>
                                    <Undo2 className="w-4 h-4 mr-1" /> Undo
                                  </Button>
                                )}
                                {canManageBills && (
                                  <>
                                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleToggleBillActive(bill)} disabled={isPending(`bill:toggle:${bill.id}`)} title={bill.isActive ? "Deactivate" : "Reactivate"}>
                                      <Ban className="w-4 h-4 text-muted-foreground" />
                                    </Button>
                                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleDeleteBill(bill)} disabled={isPending(`bill:delete:${bill.id}`)} title="Delete bill" aria-label="Delete bill">
                                      <Trash2 className="w-4 h-4 text-red-500" />
                                    </Button>
                                  </>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </CardContent>
                </GlassCard>

                {}
                <GlassCard>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                          <Repeat className="w-3.5 h-3.5" />
                        </span>
                        Shared Subscriptions
                      </CardTitle>
                      <CardDescription>Recurring services the household pays for, monthly or yearly</CardDescription>
                    </div>
                    {canManageSubscriptions && (
                      <Dialog open={isAddSubscriptionOpen} onOpenChange={setIsAddSubscriptionOpen}>
                        <DialogTrigger asChild>
                          <Button size="sm" variant="outline">
                            <Plus className="w-4 h-4 mr-2" /> Add Subscription
                          </Button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Add a shared subscription</DialogTitle>
                            <DialogDescription>Track a recurring service like streaming or software across the household.</DialogDescription>
                          </DialogHeader>
                          <div className="space-y-3">
                            <div className="grid grid-cols-2 gap-3">
                              <div className="space-y-2">
                                <Label htmlFor="sub-name">Name</Label>
                                <Input id="sub-name" value={subscriptionName} onChange={(e) => setSubscriptionName(e.target.value)} placeholder="Netflix" />
                              </div>
                              <div className="space-y-2">
                                <Label htmlFor="sub-provider">Provider (optional)</Label>
                                <Input id="sub-provider" value={subscriptionProvider} onChange={(e) => setSubscriptionProvider(e.target.value)} placeholder="Netflix Inc." />
                              </div>
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="sub-category">Category</Label>
                              <Select value={subscriptionCategory} onValueChange={setSubscriptionCategory}>
                                <SelectTrigger id="sub-category"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  {categories.map((cat) => (
                                    <SelectItem key={cat.value} value={cat.value}>{cat.icon} {cat.label}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="grid grid-cols-3 gap-3">
                              <div className="space-y-2">
                                <Label htmlFor="sub-amount">Amount</Label>
                                <Input id="sub-amount" type="number" value={subscriptionAmount} onChange={(e) => setSubscriptionAmount(e.target.value)} placeholder="15.99" />
                              </div>
                              <div className="space-y-2">
                                <Label htmlFor="sub-billing-cycle">Billing cycle</Label>
                                <Select value={subscriptionBillingCycle} onValueChange={(v) => setSubscriptionBillingCycle(v as "monthly" | "yearly")}>
                                  <SelectTrigger id="sub-billing-cycle"><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="monthly">Monthly</SelectItem>
                                    <SelectItem value="yearly">Yearly</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-2">
                                <Label htmlFor="sub-next-billing">Next billing date</Label>
                                <Input id="sub-next-billing" type="date" value={subscriptionNextBillingDate} onChange={(e) => setSubscriptionNextBillingDate(e.target.value)} />
                              </div>
                            </div>
                          </div>
                          <DialogFooter>
                            <Button onClick={handleAddSubscription} disabled={!subscriptionName.trim() || !subscriptionAmount || !subscriptionNextBillingDate || isAddingSubscription}>Add subscription</Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    )}
                  </CardHeader>
                  <CardContent>
                    {state.subscriptions.length === 0 ? (
                      <p className="text-sm text-muted-foreground text-center py-8">
                        No shared subscriptions yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {state.subscriptions.map((subscription) => {
                          const cat = categories.find((c) => c.value === subscription.category)
                          return (
                            <div key={subscription.id} className={`flex items-center justify-between p-3 rounded-lg transition-colors hover:bg-accent ${subscription.isActive ? "bg-muted" : "bg-muted/40 opacity-60"}`}>
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 bg-background flex items-center justify-center text-lg">
                                  {cat?.icon || <Repeat className="w-4 h-4" />}
                                </div>
                                <div>
                                  <div className="text-sm font-medium flex items-center gap-2">
                                    {subscription.name}
                                    {!subscription.isActive && <Badge variant="secondary" className="text-[10px]">Inactive</Badge>}
                                  </div>
                                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                                    <CalendarClock className="w-3 h-3" />
                                    {subscription.provider ? `${subscription.provider} • ` : ""}
                                    {subscription.billingCycle === "yearly" ? "Yearly" : "Monthly"} • {currencySymbol}{subscription.amount.toLocaleString()} • Next {formatDateOnly(subscription.nextBillingDate)}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <Badge variant={subscription.paidForCurrentCycle ? "secondary" : "outline"} className={subscription.paidForCurrentCycle ? "text-success border-success/30" : ""}>
                                  {subscription.paidForCurrentCycle ? "Paid" : "Unpaid"}
                                </Badge>
                                {canPaySubscriptions && !subscription.paidForCurrentCycle && (
                                  <Button size="sm" onClick={() => handlePaySubscription(subscription)} disabled={isPending(`subscription:pay:${subscription.id}`)}>
                                    <Check className="w-4 h-4 mr-1" /> Mark paid
                                  </Button>
                                )}
                                {subscription.paidForCurrentCycle && (canManageSubscriptions || subscription.currentPayment?.paidBy === authState.user?.id) && (
                                  <Button variant="ghost" size="sm" onClick={() => handleUndoSubscriptionPayment(subscription)} disabled={isPending(`subscription:pay:${subscription.id}`)}>
                                    <Undo2 className="w-4 h-4 mr-1" /> Undo
                                  </Button>
                                )}
                                {canManageSubscriptions && (
                                  <>
                                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleToggleSubscriptionActive(subscription)} disabled={isPending(`subscription:toggle:${subscription.id}`)} title={subscription.isActive ? "Deactivate" : "Reactivate"}>
                                      <Ban className="w-4 h-4 text-muted-foreground" />
                                    </Button>
                                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleDeleteSubscription(subscription)} disabled={isPending(`subscription:delete:${subscription.id}`)} title="Delete subscription" aria-label="Delete subscription">
                                      <Trash2 className="w-4 h-4 text-red-500" />
                                    </Button>
                                  </>
                                )}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </CardContent>
                </GlassCard>

                {}
                <GlassCard>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                          <PiggyBank className="w-3.5 h-3.5" />
                        </span>
                        Family Savings Goals
                      </CardTitle>
                      <CardDescription>Save toward something together, one contribution at a time</CardDescription>
                    </div>
                    {canManageGoals && (
                      <Dialog open={isAddGoalOpen} onOpenChange={setIsAddGoalOpen}>
                        <DialogTrigger asChild>
                          <Button size="sm" variant="outline">
                            <Plus className="w-4 h-4 mr-2" /> Add Goal
                          </Button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Add a savings goal</DialogTitle>
                            <DialogDescription>Set a target amount the household can contribute toward together.</DialogDescription>
                          </DialogHeader>
                          <div className="space-y-3">
                            <div className="space-y-2">
                              <Label htmlFor="goal-name">Name</Label>
                              <Input id="goal-name" value={goalName} onChange={(e) => setGoalName(e.target.value)} placeholder="Vacation Fund" />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <div className="space-y-2">
                                <Label htmlFor="goal-target">Target amount</Label>
                                <Input id="goal-target" type="number" value={goalTargetAmount} onChange={(e) => setGoalTargetAmount(e.target.value)} placeholder="2000" />
                              </div>
                              <div className="space-y-2">
                                <Label htmlFor="goal-date">Target date (optional)</Label>
                                <Input id="goal-date" type="date" value={goalTargetDate} onChange={(e) => setGoalTargetDate(e.target.value)} />
                              </div>
                            </div>
                          </div>
                          <DialogFooter>
                            <Button onClick={handleAddGoal} disabled={!goalName.trim() || !goalTargetAmount || isAddingGoal}>Add goal</Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    )}
                  </CardHeader>
                  <CardContent>
                    {state.goals.length === 0 ? (
                      <p className="text-sm text-muted-foreground text-center py-8">
                        No savings goals yet.
                      </p>
                    ) : (
                      <div className="space-y-4">
                        {state.goals.map((goal) => (
                          <div key={goal.id} className={`p-4 rounded-lg space-y-3 transition-colors hover:bg-accent ${goal.isActive ? "bg-muted" : "bg-muted/40 opacity-60"}`}>
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <div className="w-8 h-8 bg-background flex items-center justify-center">
                                  <PiggyBank className="w-4 h-4 text-primary" />
                                </div>
                                <div>
                                  <div className="text-sm font-medium flex items-center gap-2">
                                    {goal.name}
                                    {!goal.isActive && <Badge variant="secondary" className="text-[10px]">Inactive</Badge>}
                                    {goal.isAchieved && <Badge variant="secondary" className="text-[10px] text-success border-success/30">Achieved</Badge>}
                                  </div>
                                  {goal.targetDate && (
                                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                                      <Target className="w-3 h-3" /> By {formatDateOnly(goal.targetDate)}
                                    </p>
                                  )}
                                </div>
                              </div>
                              {canManageGoals && (
                                <div className="flex items-center gap-1">
                                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleToggleGoalActive(goal)} disabled={isPending(`goal:toggle:${goal.id}`)} title={goal.isActive ? "Deactivate" : "Reactivate"}>
                                    <Ban className="w-4 h-4 text-muted-foreground" />
                                  </Button>
                                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleDeleteGoal(goal)} disabled={isPending(`goal:delete:${goal.id}`)} title="Delete goal" aria-label="Delete goal">
                                    <Trash2 className="w-4 h-4 text-red-500" />
                                  </Button>
                                </div>
                              )}
                            </div>

                            <div className="space-y-1">
                              <div className="flex justify-between text-sm">
                                <span>{currencySymbol}{goal.savedAmount.toLocaleString()} of {currencySymbol}{goal.targetAmount.toLocaleString()}</span>
                                <span className="text-muted-foreground">{goal.percentComplete}%</span>
                              </div>
                              <div className="h-2 w-full bg-background/60">
                                <div
                                  className={`h-2 ${goal.isAchieved ? "bg-success" : "bg-primary"}`}
                                  style={{ width: `${Math.min(100, goal.percentComplete)}%` }}
                                />
                              </div>
                            </div>

                            {canContribute && (
                              <div className="flex items-center gap-2">
                                <div className="relative flex-1">
                                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">{currencySymbol}</span>
                                  <Input
                                    type="number"
                                    className="pl-8 h-8"
                                    placeholder="Amount"
                                    value={contributionDrafts[goal.id] ?? ""}
                                    onChange={(e) => setContributionDrafts((prev) => ({ ...prev, [goal.id]: e.target.value }))}
                                  />
                                </div>
                                <Button size="sm" onClick={() => handleContribute(goal)} disabled={isPending(`goal:contribute:${goal.id}`)}>
                                  <Coins className="w-4 h-4 mr-1" /> Contribute
                                </Button>
                              </div>
                            )}

                            {goal.contributions.length > 0 && (
                              <div className="space-y-1 pt-1 border-t">
                                {goal.contributions.slice(0, 5).map((c) => {
                                  const canRemove = canManageGoals || c.contributedBy === authState.user?.id
                                  return (
                                    <div key={c.id} className="flex items-center justify-between text-xs text-muted-foreground">
                                      <span>{currencySymbol}{c.amount.toLocaleString()} • {new Date(c.contributedAt).toLocaleDateString()}</span>
                                      {canRemove && (
                                        <Button variant="ghost" size="sm" className="h-6 px-2" onClick={() => handleRemoveContribution(goal, c.id)} disabled={isPending(`goal:contribution:remove:${c.id}`)}>
                                          <XIcon className="w-3 h-3" />
                                        </Button>
                                      )}
                                    </div>
                                  )
                                })}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </GlassCard>

                </TabsContent>

                {}
                <TabsContent value="activity" className="space-y-6">
                <GlassCard>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                        <CalendarClock className="w-3.5 h-3.5" />
                      </span>
                      Activity
                    </CardTitle>
                    <CardDescription>Transactions, bill and subscription payments, and contributions across {currentHousehold.name}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {activityError ? (
                      <p className="text-sm text-destructive text-center py-8">Couldn&apos;t load activity.</p>
                    ) : activity.length === 0 ? (
                      <p className="text-sm text-muted-foreground text-center py-8">
                        No activity yet. Share an expense, pay a bill or subscription, or record a contribution.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {activity.map((e) => {
                          const isNegative = e.type === "transaction" && (e.transactionType === "expense" || e.transactionType === "transfer")
                          return (
                            <div key={e.id} className="flex items-center justify-between p-3 bg-muted rounded-lg transition-colors hover:bg-accent">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 bg-background flex items-center justify-center text-lg">
                                  {ACTIVITY_ICON[e.type]}
                                </div>
                                <div>
                                  <p className="text-sm font-medium">{e.description}</p>
                                  <p className="text-xs text-muted-foreground">
                                    {e.actorName} • {new Date(e.occurredAt).toLocaleDateString()}
                                  </p>
                                </div>
                              </div>
                              <span className={`font-semibold text-sm tabular-nums ${isNegative ? "" : "text-success"}`}>
                                {isNegative ? "-" : "+"}{currencySymbol}{e.amount.toLocaleString()}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </CardContent>
                </GlassCard>
                </TabsContent>
              </Tabs>
            )}
          </>
        )}
      </div>
    </AppShell>
  )
}
