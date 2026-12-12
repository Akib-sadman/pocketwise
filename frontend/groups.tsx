"use client"

import { useState } from "react"
import { getCurrencySymbol, formatMoney } from "./lib/currency"
import { Plus, Trash2, Edit, X, Users, Check, Receipt, Scale, ArrowRight, ScanLine, Loader2, AlertTriangle, Link2, Copy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog"
import { CATEGORIES } from "./lib/categories"
import { useGroups, type Group, type GroupType, type GroupMember, type GroupExpense, type SplitType, type GroupBalancesResponse, type GroupSettlement } from "./contexts/groups-context"
import { useAuth } from "./contexts/auth-context"
import { useAccounts } from "./contexts/account-context"
import { ReceiptSplitDialog } from "@/components/splitly/receipt-split-dialog"
import { hoverLift } from "@/lib/motion"
import { cn } from "@/lib/utils"
import { todayYmd } from "./lib/dates"

const GROUP_TYPE_LABELS: Record<GroupType, string> = {
  trip: "Trip",
  apartment: "Apartment",
  family_event: "Family Event",
  friends: "Friends",
  project: "Project",
  other: "Other",
}

interface GroupFormState {
  name: string
  groupType: GroupType
  currency: string
}

const EMPTY_GROUP_FORM: GroupFormState = { name: "", groupType: "trip", currency: "BDT" }

const SPLIT_TYPE_LABELS: Record<SplitType, string> = { equal: "Equal", exact: "Exact amounts", percentage: "Percentage", item: "By item" }

interface ItemDraft {
  key: string
  name: string
  amount: string
  memberIds: string[]
}

interface ExpenseFormState {
  description: string
  amount: string
  paidBy: string
  category: string
  expenseDate: string
  accountId: string
  splitType: SplitType
  memberValues: Record<string, string>
  memberIncluded: Record<string, boolean>
  items: ItemDraft[]
}

function emptyExpenseForm(members: GroupMember[]): ExpenseFormState {
  return {
    description: "",
    amount: "",
    paidBy: members[0]?.id ?? "",
    category: "",
    expenseDate: todayYmd(),
    accountId: "",
    splitType: "equal",
    memberValues: {},
    memberIncluded: Object.fromEntries(members.map((m) => [m.id, true])),
    items: [],
  }
}

export default function Groups() {
  const { state, reloadGroups, createGroup, updateGroup, deleteGroup, addMember, renameMember, removeMember, generateShareLink, revokeShareLink, fetchExpenses, addExpense, removeExpense, fetchBalances, fetchSettlements, addSettlement, removeSettlement } = useGroups()
  const { state: authState } = useAuth()
  const { state: accountState, refreshAccounts } = useAccounts()
  const activeAccounts = accountState.accounts.filter((a) => a.isActive)

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingGroup, setEditingGroup] = useState<Group | null>(null)
  const [form, setForm] = useState<GroupFormState>(EMPTY_GROUP_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const [membersOpen, setMembersOpen] = useState(false)
  const [membersFor, setMembersFor] = useState<Group | null>(null)
  const [memberMode, setMemberMode] = useState<"placeholder" | "email">("placeholder")
  const [memberName, setMemberName] = useState("")
  const [memberEmail, setMemberEmail] = useState("")
  const [memberError, setMemberError] = useState<string | null>(null)
  const [addingMember, setAddingMember] = useState(false)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState("")
  const [renameSubmitting, setRenameSubmitting] = useState(false)

  const [shareLinkMember, setShareLinkMember] = useState<GroupMember | null>(null)
  const [shareLinkResult, setShareLinkResult] = useState<{ url: string; expiresAt: string } | null>(null)
  const [shareLinkBusy, setShareLinkBusy] = useState(false)
  const [shareLinkError, setShareLinkError] = useState<string | null>(null)
  const [shareLinkCopied, setShareLinkCopied] = useState(false)

  const [expensesOpen, setExpensesOpen] = useState(false)
  const [expensesForId, setExpensesForId] = useState<string | null>(null)
  const [expenses, setExpenses] = useState<GroupExpense[]>([])
  const [expensesLoading, setExpensesLoading] = useState(false)
  const [expensesError, setExpensesError] = useState<string | null>(null)
  const [expenseForm, setExpenseForm] = useState<ExpenseFormState | null>(null)
  const [expenseFormError, setExpenseFormError] = useState<string | null>(null)
  const [savingExpense, setSavingExpense] = useState(false)

  const [balancesOpen, setBalancesOpen] = useState(false)
  const [balancesForGroup, setBalancesForGroup] = useState<Group | null>(null)
  const [balancesData, setBalancesData] = useState<GroupBalancesResponse | null>(null)
  const [balancesLoading, setBalancesLoading] = useState(false)
  const [balancesError, setBalancesError] = useState<string | null>(null)
  const [settlements, setSettlements] = useState<GroupSettlement[]>([])
  const [settlingKey, setSettlingKey] = useState<string | null>(null)
  const [settleError, setSettleError] = useState<string | null>(null)

  const [scanReceiptFor, setScanReceiptFor] = useState<Group | null>(null)

  const openCreate = () => {
    setEditingGroup(null)
    setForm(EMPTY_GROUP_FORM)
    setFormError(null)
    setDialogOpen(true)
  }

  const openEdit = (group: Group) => {
    setEditingGroup(group)
    setForm({ name: group.name, groupType: group.groupType, currency: group.currency })
    setFormError(null)
    setDialogOpen(true)
  }

  const handleSubmit = async () => {
    if (!form.name.trim()) return setFormError("Name is required.")
    setSaving(true)
    setFormError(null)
    const result = editingGroup
      ? await updateGroup(editingGroup.id, { name: form.name.trim(), groupType: form.groupType, currency: form.currency })
      : await createGroup({ name: form.name.trim(), groupType: form.groupType, currency: form.currency })
    setSaving(false)
    if (!result.success) return setFormError(result.error || "Could not save group.")
    setDialogOpen(false)
  }

  const handleDelete = async (group: Group) => {
    setActionError(null)
    const result = await deleteGroup(group.id)
    if (!result.success) setActionError(result.error || "Could not delete group.")
  }

  const openMembers = (group: Group) => {
    const fresh = state.groups.find((g) => g.id === group.id) || group
    setMembersFor(fresh)
    setMemberMode("placeholder")
    setMemberName("")
    setMemberEmail("")
    setMemberError(null)
    setRenamingId(null)
    setMembersOpen(true)
  }

  const liveMembersFor = membersFor ? state.groups.find((g) => g.id === membersFor.id) || membersFor : null

  const handleAddMember = async () => {
    if (!liveMembersFor) return
    setMemberError(null)
    if (memberMode === "placeholder" && !memberName.trim()) return setMemberError("Enter a name.")
    if (memberMode === "email" && !memberEmail.trim()) return setMemberError("Enter an email.")
    setAddingMember(true)
    const result = await addMember(
      liveMembersFor.id,
      memberMode === "placeholder" ? { displayName: memberName.trim() } : { email: memberEmail.trim() }
    )
    setAddingMember(false)
    if (!result.success) return setMemberError(result.error || "Could not add member.")
    setMemberName("")
    setMemberEmail("")
  }

  const startRename = (member: GroupMember) => {
    setRenamingId(member.id)
    setRenameValue(member.displayName)
    setMemberError(null)
  }

  const submitRename = async (member: GroupMember) => {
    if (!liveMembersFor || renameSubmitting) return
    if (!renameValue.trim()) return setMemberError("Name cannot be empty.")
    setRenameSubmitting(true)
    try {
      const result = await renameMember(liveMembersFor.id, member.id, renameValue.trim())
      if (!result.success) return setMemberError(result.error || "Could not rename member.")
      setRenamingId(null)
    } finally {
      setRenameSubmitting(false)
    }
  }

  const openShareLink = (member: GroupMember) => {
    setShareLinkMember(member)
    setShareLinkResult(null)
    setShareLinkError(null)
    setShareLinkCopied(false)
  }

  const submitGenerateShareLink = async () => {
    if (!liveMembersFor || !shareLinkMember || shareLinkBusy) return
    setShareLinkBusy(true)
    setShareLinkError(null)
    setShareLinkCopied(false)
    try {
      const result = await generateShareLink(liveMembersFor.id, shareLinkMember.id)
      if (!result.success || !result.data) return setShareLinkError(result.error || "Could not create a share link.")
      setShareLinkResult({ url: result.data.url, expiresAt: result.data.expiresAt })
    } finally {
      setShareLinkBusy(false)
    }
  }

  const submitRevokeShareLink = async () => {
    if (!liveMembersFor || !shareLinkMember || shareLinkBusy) return
    setShareLinkBusy(true)
    setShareLinkError(null)
    try {
      const result = await revokeShareLink(liveMembersFor.id, shareLinkMember.id)
      if (!result.success) return setShareLinkError(result.error || "Could not revoke the share link.")
      setShareLinkResult(null)
    } finally {
      setShareLinkBusy(false)
    }
  }

  const copyShareLink = async () => {
    if (!shareLinkResult) return
    try {
      await navigator.clipboard.writeText(shareLinkResult.url)
      setShareLinkCopied(true)
    } catch {
    }
  }

  const handleRemoveMember = async (member: GroupMember) => {
    if (!liveMembersFor) return
    setMemberError(null)
    const result = await removeMember(liveMembersFor.id, member.id)
    if (!result.success) setMemberError(result.error || "Could not remove member.")
  }

  const expensesForGroup = expensesForId ? state.groups.find((g) => g.id === expensesForId) ?? null : null

  const openExpenses = async (group: Group) => {
    setExpensesForId(group.id)
    setExpensesError(null)
    setExpenseFormError(null)
    setExpenseForm(null)
    setExpensesOpen(true)
    setExpensesLoading(true)
    const result = await fetchExpenses(group.id)
    setExpensesLoading(false)
    if (!result.success) return setExpensesError(result.error || "Could not load expenses.")
    setExpenses(result.data || [])
  }

  const reloadExpenses = async () => {
    if (!expensesForId) return
    const result = await fetchExpenses(expensesForId)
    if (result.success) setExpenses(result.data || [])
  }

  const openAddExpense = () => {
    if (!expensesForGroup) return
    setExpenseForm(emptyExpenseForm(expensesForGroup.members.filter((m) => m.isActive)))
    setExpenseFormError(null)
  }

  const handleAddExpense = async () => {
    if (!expensesForGroup || !expenseForm) return
    if (!expenseForm.description.trim()) return setExpenseFormError("Description is required.")
    if (!expenseForm.paidBy) return setExpenseFormError("Choose who paid.")

    if (expenseForm.splitType === "item") {
      if (expenseForm.items.length === 0) return setExpenseFormError("Add at least one item.")
      for (const item of expenseForm.items) {
        if (!item.name.trim()) return setExpenseFormError("Every item needs a name.")
        const itemAmount = Number.parseFloat(item.amount)
        if (!Number.isFinite(itemAmount) || itemAmount <= 0) return setExpenseFormError(`"${item.name || "An item"}" needs an amount greater than 0.`)
        if (item.memberIds.length === 0) return setExpenseFormError(`Assign at least one member to "${item.name}".`)
      }
      const items = expenseForm.items.map((item) => ({ name: item.name.trim(), amount: Number.parseFloat(item.amount), memberIds: item.memberIds }))
      const amount = items.reduce((sum, item) => sum + item.amount, 0)

      setSavingExpense(true)
      setExpenseFormError(null)
      const result = await addExpense(expensesForGroup.id, {
        description: expenseForm.description.trim(),
        amount,
        paidBy: expenseForm.paidBy,
        category: expenseForm.category || undefined,
        expenseDate: expenseForm.expenseDate,
        accountId: expenseForm.accountId || undefined,
        splitType: "item",
        items,
      })
      setSavingExpense(false)
      if (!result.success) return setExpenseFormError(result.error || "Could not add expense.")
      setExpenseForm(null)
      refreshAccounts().catch(() => {})
      await reloadExpenses()
      return
    }

    const amount = Number.parseFloat(expenseForm.amount)
    if (!Number.isFinite(amount) || amount <= 0) return setExpenseFormError("Amount must be greater than 0.")

    const includedMembers = expensesForGroup.members.filter((m) => m.isActive && expenseForm.memberIncluded[m.id])
    if (expenseForm.splitType === "equal" && includedMembers.length === 0) {
      return setExpenseFormError("Select at least one member to split with.")
    }

    let shares
    if (expenseForm.splitType === "equal") {
      shares = includedMembers.map((m) => ({ groupMemberId: m.id }))
    } else if (expenseForm.splitType === "exact") {
      const active = expensesForGroup.members.filter((m) => m.isActive && Number.parseFloat(expenseForm.memberValues[m.id] || "") > 0)
      if (active.length === 0) return setExpenseFormError("Enter an amount for at least one member.")
      shares = active.map((m) => ({ groupMemberId: m.id, amount: Number.parseFloat(expenseForm.memberValues[m.id]) }))
    } else {
      const active = expensesForGroup.members.filter((m) => m.isActive && Number.parseFloat(expenseForm.memberValues[m.id] || "") > 0)
      if (active.length === 0) return setExpenseFormError("Enter a percentage for at least one member.")
      shares = active.map((m) => ({ groupMemberId: m.id, percentage: Number.parseFloat(expenseForm.memberValues[m.id]) }))
    }

    setSavingExpense(true)
    setExpenseFormError(null)
    const result = await addExpense(expensesForGroup.id, {
      description: expenseForm.description.trim(),
      amount,
      paidBy: expenseForm.paidBy,
      category: expenseForm.category || undefined,
      expenseDate: expenseForm.expenseDate,
      accountId: expenseForm.accountId || undefined,
      splitType: expenseForm.splitType,
      shares,
    })
    setSavingExpense(false)
    if (!result.success) return setExpenseFormError(result.error || "Could not add expense.")
    setExpenseForm(null)
    refreshAccounts().catch(() => {})
    await reloadExpenses()
  }

  const addItemDraft = () => {
    setExpenseForm((f) => (f ? { ...f, items: [...f.items, { key: `${Date.now()}-${Math.random()}`, name: "", amount: "", memberIds: [] }] } : f))
  }

  const updateItemDraft = (key: string, patch: Partial<ItemDraft>) => {
    setExpenseForm((f) => (f ? { ...f, items: f.items.map((it) => (it.key === key ? { ...it, ...patch } : it)) } : f))
  }

  const removeItemDraft = (key: string) => {
    setExpenseForm((f) => (f ? { ...f, items: f.items.filter((it) => it.key !== key) } : f))
  }

  const toggleItemMember = (key: string, memberId: string) => {
    setExpenseForm((f) => {
      if (!f) return f
      return {
        ...f,
        items: f.items.map((it) =>
          it.key === key ? { ...it, memberIds: it.memberIds.includes(memberId) ? it.memberIds.filter((id) => id !== memberId) : [...it.memberIds, memberId] } : it
        ),
      }
    })
  }

  const itemsTotal = (form: ExpenseFormState): number => form.items.reduce((sum, it) => sum + (Number.parseFloat(it.amount) || 0), 0)

  const handleRemoveExpense = async (expense: GroupExpense) => {
    if (!expensesForGroup) return
    setExpensesError(null)
    const result = await removeExpense(expensesForGroup.id, expense.id)
    if (!result.success) return setExpensesError(result.error || "Could not remove expense.")
    await reloadExpenses()
  }

  const expenseMemberName = (memberId: string): string => expensesForGroup?.members.find((m) => m.id === memberId)?.displayName ?? "Unknown"

  const openBalances = async (group: Group) => {
    setBalancesForGroup(group)
    setBalancesError(null)
    setBalancesData(null)
    setSettlements([])
    setSettleError(null)
    setBalancesOpen(true)
    setBalancesLoading(true)
    const [balancesResult, settlementsResult] = await Promise.all([fetchBalances(group.id), fetchSettlements(group.id)])
    setBalancesLoading(false)
    if (!balancesResult.success) return setBalancesError(balancesResult.error || "Could not load balances.")
    setBalancesData(balancesResult.data || { balances: [], settlementPlan: [] })
    if (settlementsResult.success) setSettlements(settlementsResult.data || [])
  }

  const reloadBalances = async () => {
    if (!balancesForGroup) return
    const [balancesResult, settlementsResult] = await Promise.all([fetchBalances(balancesForGroup.id), fetchSettlements(balancesForGroup.id)])
    if (balancesResult.success) setBalancesData(balancesResult.data || { balances: [], settlementPlan: [] })
    if (settlementsResult.success) setSettlements(settlementsResult.data || [])
  }

  const handleSettleUp = async (fromMemberId: string, toMemberId: string, amount: number) => {
    if (!balancesForGroup) return
    const key = `${fromMemberId}-${toMemberId}`
    setSettleError(null)
    setSettlingKey(key)
    const result = await addSettlement(balancesForGroup.id, { fromMemberId, toMemberId, amount })
    setSettlingKey(null)
    if (!result.success) return setSettleError(result.error || "Could not record settlement.")
    await reloadBalances()
  }

  const handleRemoveSettlement = async (settlement: GroupSettlement) => {
    if (!balancesForGroup) return
    setSettleError(null)
    setSettlingKey(settlement.id)
    const result = await removeSettlement(balancesForGroup.id, settlement.id)
    setSettlingKey(null)
    if (!result.success) return setSettleError(result.error || "Could not remove settlement.")
    await reloadBalances()
  }

  const balancesMemberName = (memberId: string): string =>
    balancesData?.balances.find((b) => b.groupMemberId === memberId)?.displayName ?? balancesForGroup?.members.find((m) => m.id === memberId)?.displayName ?? "Unknown"

  const isNewUser = state.groups.length === 0 && !state.isLoading && !state.loadError

  return (
    <div className="space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <p className="hidden sm:block text-muted-foreground">Ad-hoc groups for splitting expenses - trips, apartments, friends, and more.</p>
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button onClick={openCreate} className="bg-primary hover:bg-primary/90">
                  <Plus className="w-4 h-4 mr-2" />
                  New Group
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{editingGroup ? "Edit Group" : "New Group"}</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                  {formError && (
                    <Alert className="border-red-500/30 bg-red-500/10">
                      <AlertDescription className="text-red-700 dark:text-red-300">{formError}</AlertDescription>
                    </Alert>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="group-name">Name</Label>
                    <Input id="group-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Bali Trip 2026" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="group-type">Type</Label>
                    <Select value={form.groupType} onValueChange={(v) => setForm((f) => ({ ...f, groupType: v as GroupType }))}>
                      <SelectTrigger id="group-type">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(GROUP_TYPE_LABELS) as GroupType[]).map((t) => (
                          <SelectItem key={t} value={t}>
                            {GROUP_TYPE_LABELS[t]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="group-currency">Currency</Label>
                    <Input
                      id="group-currency"
                      value={form.currency}
                      maxLength={3}
                      onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))}
                      placeholder="BDT"
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button onClick={handleSubmit} disabled={saving}>
                    {saving ? "Saving..." : editingGroup ? "Save changes" : "Create group"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>

          {actionError && (
            <Alert className="border-red-500/30 bg-red-500/10">
              <AlertDescription className="text-red-700 dark:text-red-300">{actionError}</AlertDescription>
            </Alert>
          )}

          {}
          {state.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-10 justify-center">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading groups...
            </div>
          ) : state.loadError ? (
            <Card>
              <CardContent className="py-10 text-center space-y-4">
                <AlertTriangle className="w-10 h-10 text-destructive mx-auto" />
                <div>
                  <h3 className="font-semibold">Couldn&apos;t load your groups</h3>
                  <p className="text-muted-foreground text-sm">{state.loadError}</p>
                </div>
                <Button onClick={() => reloadGroups()} variant="outline">
                  Try Again
                </Button>
              </CardContent>
            </Card>
          ) : isNewUser ? (
            <Card>
              <CardContent className="py-10 text-center text-muted-foreground">
                No groups yet. Create one for a trip, apartment, or any shared expenses.
              </CardContent>
            </Card>
          ) : null}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {state.groups.map((group) => {
              const isCreator = group.createdBy === authState.user?.id
              const activeMembers = group.members.filter((m) => m.isActive)
              return (
                <Card key={group.id} className={cn(hoverLift, !group.isActive && "opacity-60")}>
                  <CardHeader>
                    <CardTitle className="flex items-center justify-between">
                      <span>{group.name}</span>
                      <Badge variant="secondary">{GROUP_TYPE_LABELS[group.groupType]}</Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                      <Users className="w-3.5 h-3.5" />
                      <span>
                        {activeMembers.length} member{activeMembers.length === 1 ? "" : "s"} - {group.currency}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeMembers.slice(0, 5).map((m) => (
                        <Badge key={m.id} variant="outline" className="font-normal">
                          {m.displayName}
                          {m.userId == null && " (placeholder)"}
                        </Badge>
                      ))}
                      {activeMembers.length > 5 && <Badge variant="outline">+{activeMembers.length - 5} more</Badge>}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button size="sm" variant="outline" onClick={() => openMembers(group)}>
                        <Users className="w-3.5 h-3.5 mr-1.5" />
                        Members
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => openExpenses(group)}>
                        <Receipt className="w-3.5 h-3.5 mr-1.5" />
                        Expenses
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => openBalances(group)}>
                        <Scale className="w-3.5 h-3.5 mr-1.5" />
                        Balances
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setScanReceiptFor(group)}>
                        <ScanLine className="w-3.5 h-3.5 mr-1.5" />
                        Scan Receipt
                      </Button>
                      {isCreator && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => openEdit(group)}>
                            <Edit className="w-3.5 h-3.5" />
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => handleDelete(group)}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>

      <Dialog open={membersOpen} onOpenChange={setMembersOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Members{liveMembersFor ? ` - ${liveMembersFor.name}` : ""}</DialogTitle>
          </DialogHeader>
          {memberError && (
            <Alert className="border-red-500/30 bg-red-500/10">
              <AlertDescription className="text-red-700 dark:text-red-300">{memberError}</AlertDescription>
            </Alert>
          )}
          {liveMembersFor && (
            <div className="space-y-4">
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {liveMembersFor.members
                  .filter((m) => m.isActive)
                  .map((m) => {
                    const isGroupCreator = m.userId === liveMembersFor.createdBy
                    return (
                      <div key={m.id} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-muted">
                        {renamingId === m.id ? (
                          <div className="flex items-center gap-2 flex-1">
                            <Input
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              className="h-8"
                              disabled={renameSubmitting}
                            />
                            <Button size="sm" variant="ghost" onClick={() => submitRename(m)} disabled={renameSubmitting} aria-label="Save name">
                              <Check className="w-4 h-4" />
                            </Button>
                          </div>
                        ) : (
                          <>
                            <span className="text-sm">
                              {m.displayName}
                              {m.userId == null && <span className="text-muted-foreground"> - placeholder</span>}
                              {isGroupCreator && <span className="text-muted-foreground"> - creator</span>}
                            </span>
                            {liveMembersFor.createdBy === authState.user?.id && (
                              <div className="flex items-center gap-1">
                                <button onClick={() => startRename(m)} aria-label={`Rename ${m.displayName}`} className="hover:text-primary p-1">
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                                {!isGroupCreator && (
                                  <button onClick={() => openShareLink(m)} aria-label={`Share link for ${m.displayName}`} className="hover:text-primary p-1">
                                    <Link2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {!isGroupCreator && (
                                  <button onClick={() => handleRemoveMember(m)} aria-label={`Remove ${m.displayName}`} className="hover:text-red-500 p-1">
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )
                  })}
              </div>

              {liveMembersFor.createdBy === authState.user?.id && (
                <div className="space-y-2 pt-2 border-t">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={memberMode === "placeholder" ? "default" : "outline"}
                      onClick={() => {
                        setMemberMode("placeholder")
                        setMemberError(null)
                      }}
                    >
                      Add by name
                    </Button>
                    <Button
                      size="sm"
                      variant={memberMode === "email" ? "default" : "outline"}
                      onClick={() => {
                        setMemberMode("email")
                        setMemberError(null)
                      }}
                    >
                      Link an account
                    </Button>
                  </div>
                  {memberMode === "placeholder" ? (
                    <div className="flex items-center gap-2">
                      <Input placeholder="e.g. Rakib (no account needed)" value={memberName} onChange={(e) => setMemberName(e.target.value)} />
                      <Button size="sm" onClick={handleAddMember} disabled={addingMember}>
                        Add
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Input type="email" placeholder="friend@example.com" value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)} />
                      <Button size="sm" onClick={handleAddMember} disabled={addingMember}>
                        Add
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={shareLinkMember !== null} onOpenChange={(open) => !open && setShareLinkMember(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share link for {shareLinkMember?.displayName}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Anyone with this link can see {shareLinkMember?.displayName}&apos;s balance and expenses in this group -
              no account needed. Generating a new link disables the old one.
            </p>
            {shareLinkError && (
              <Alert className="border-red-500/30 bg-red-500/10">
                <AlertDescription className="text-red-700 dark:text-red-300">{shareLinkError}</AlertDescription>
              </Alert>
            )}
            {shareLinkResult ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Input readOnly value={shareLinkResult.url} className="text-xs" />
                  <Button type="button" size="icon" variant="outline" onClick={copyShareLink} aria-label="Copy link">
                    <Copy className="w-4 h-4" />
                  </Button>
                </div>
                {shareLinkCopied && <p className="text-xs text-muted-foreground">Copied. This link won&apos;t be shown again - generating a new one replaces it.</p>}
                <p className="text-xs text-muted-foreground">Expires {new Date(shareLinkResult.expiresAt).toLocaleDateString()}</p>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={submitGenerateShareLink} disabled={shareLinkBusy}>
                {shareLinkBusy ? "Working..." : shareLinkResult ? "Regenerate" : "Generate link"}
              </Button>
              {shareLinkResult && (
                <Button type="button" variant="outline" onClick={submitRevokeShareLink} disabled={shareLinkBusy}>
                  Revoke
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={expensesOpen} onOpenChange={setExpensesOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Expenses{expensesForGroup ? ` - ${expensesForGroup.name}` : ""}</DialogTitle>
          </DialogHeader>
          {expensesError && (
            <Alert className="border-red-500/30 bg-red-500/10">
              <AlertDescription className="text-red-700 dark:text-red-300">{expensesError}</AlertDescription>
            </Alert>
          )}
          {expensesForGroup && (
            <div className="space-y-4">
              {expensesLoading && <p className="text-sm text-muted-foreground">Loading...</p>}
              {!expensesLoading && expenses.length === 0 && <p className="text-sm text-muted-foreground">No expenses logged yet.</p>}
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {expenses.map((expense) => {
                  const canManage = expense.createdBy === authState.user?.id || expensesForGroup.createdBy === authState.user?.id
                  return (
                    <div key={expense.id} className="p-3 rounded-lg bg-muted space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-sm">{expense.description}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm">
                            {formatMoney(expense.amount, getCurrencySymbol(expensesForGroup.currency), { exact: true })}
                          </span>
                          {canManage && (
                            <button onClick={() => handleRemoveExpense(expense)} aria-label={`Delete ${expense.description}`} className="hover:text-red-500">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Paid by {expenseMemberName(expense.paidBy)} - {expense.expenseDate} - {SPLIT_TYPE_LABELS[expense.splitType]} split
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {expense.shares.map((s) => (
                          <Badge key={s.id} variant="outline" className="font-normal text-xs">
                            {expenseMemberName(s.groupMemberId)}: {formatMoney(s.amount, getCurrencySymbol(expensesForGroup.currency), { exact: true })}
                          </Badge>
                        ))}
                      </div>
                      {expense.splitType === "item" && expense.items && (
                        <div className="pt-1 space-y-1">
                          {expense.items.map((item) => (
                            <p key={item.id} className="text-xs text-muted-foreground">
                              {item.name} ({formatMoney(item.amount, getCurrencySymbol(expensesForGroup.currency), { exact: true })}) - {item.memberIds.map((id) => expenseMemberName(id)).join(", ")}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {!expenseForm ? (
                <Button size="sm" onClick={openAddExpense}>
                  <Plus className="w-3.5 h-3.5 mr-1.5" />
                  Add expense
                </Button>
              ) : (
                <div className="space-y-3 pt-2 border-t">
                  {expenseFormError && (
                    <Alert className="border-red-500/30 bg-red-500/10">
                      <AlertDescription className="text-red-700 dark:text-red-300">{expenseFormError}</AlertDescription>
                    </Alert>
                  )}
                  <div className="space-y-2">
                    <Label>Description</Label>
                    <Input value={expenseForm.description} onChange={(e) => setExpenseForm((f) => (f ? { ...f, description: e.target.value } : f))} placeholder="e.g. Dinner" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label>Amount</Label>
                      {expenseForm.splitType === "item" ? (
                        <div className="h-10 flex items-center px-3 rounded-md border bg-muted text-sm">
                          {formatMoney(itemsTotal(expenseForm), getCurrencySymbol(expensesForGroup.currency), { exact: true })} <span className="text-muted-foreground ml-1">(sum of items)</span>
                        </div>
                      ) : (
                        <Input type="number" min={0} value={expenseForm.amount} onChange={(e) => setExpenseForm((f) => (f ? { ...f, amount: e.target.value } : f))} />
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label>Date</Label>
                      <Input type="date" value={expenseForm.expenseDate} onChange={(e) => setExpenseForm((f) => (f ? { ...f, expenseDate: e.target.value } : f))} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="expense-paid-by">Paid by</Label>
                      <Select value={expenseForm.paidBy} onValueChange={(v) => setExpenseForm((f) => (f ? { ...f, paidBy: v } : f))}>
                        <SelectTrigger id="expense-paid-by">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {expensesForGroup.members
                            .filter((m) => m.isActive)
                            .map((m) => (
                              <SelectItem key={m.id} value={m.id}>
                                {m.displayName}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="expense-category">Category (optional)</Label>
                      <Select value={expenseForm.category || "none"} onValueChange={(v) => setExpenseForm((f) => (f ? { ...f, category: v === "none" ? "" : v } : f))}>
                        <SelectTrigger id="expense-category">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">None</SelectItem>
                          {CATEGORIES.map((c) => (
                            <SelectItem key={c.value} value={c.value}>
                              {c.icon} {c.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="expense-account">Record my share in</Label>
                    <Select value={expenseForm.accountId || "none"} onValueChange={(v) => setExpenseForm((f) => (f ? { ...f, accountId: v === "none" ? "" : v } : f))}>
                      <SelectTrigger id="expense-account">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No account (just my transactions)</SelectItem>
                        {activeAccounts.map((a) => (
                          <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Only what you owe is added to your own expenses - never the whole bill.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label>Split</Label>
                    <div className="flex flex-wrap gap-2">
                      {(Object.keys(SPLIT_TYPE_LABELS) as SplitType[]).map((t) => (
                        <Button
                          key={t}
                          size="sm"
                          variant={expenseForm.splitType === t ? "default" : "outline"}
                          onClick={() => setExpenseForm((f) => (f ? { ...f, splitType: t } : f))}
                        >
                          {SPLIT_TYPE_LABELS[t]}
                        </Button>
                      ))}
                    </div>
                  </div>

                  {expenseForm.splitType === "item" ? (
                    <div className="space-y-3">
                      {expenseForm.items.map((item) => (
                        <div key={item.key} className="p-3 rounded-lg border space-y-2">
                          <div className="flex items-center gap-2">
                            <Input placeholder="Item name" value={item.name} onChange={(e) => updateItemDraft(item.key, { name: e.target.value })} className="flex-1" />
                            <Input
                              type="number"
                              min={0}
                              placeholder="Amount"
                              value={item.amount}
                              onChange={(e) => updateItemDraft(item.key, { amount: e.target.value })}
                              className="w-28"
                            />
                            <button onClick={() => removeItemDraft(item.key)} aria-label="Remove item" className="hover:text-red-500">
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-3">
                            {expensesForGroup.members
                              .filter((m) => m.isActive)
                              .map((m) => (
                                <label key={m.id} className="flex items-center gap-1.5 text-sm">
                                  <input type="checkbox" checked={item.memberIds.includes(m.id)} onChange={() => toggleItemMember(item.key, m.id)} />
                                  {m.displayName}
                                </label>
                              ))}
                          </div>
                        </div>
                      ))}
                      <Button size="sm" variant="outline" onClick={addItemDraft}>
                        <Plus className="w-3.5 h-3.5 mr-1.5" />
                        Add item
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {expensesForGroup.members
                        .filter((m) => m.isActive)
                        .map((m) => (
                          <div key={m.id} className="flex items-center justify-between gap-3">
                            {expenseForm.splitType === "equal" ? (
                              <label className="flex items-center gap-2 text-sm flex-1">
                                <input
                                  type="checkbox"
                                  checked={expenseForm.memberIncluded[m.id] ?? false}
                                  onChange={(e) => setExpenseForm((f) => (f ? { ...f, memberIncluded: { ...f.memberIncluded, [m.id]: e.target.checked } } : f))}
                                />
                                {m.displayName}
                              </label>
                            ) : (
                              <>
                                <span className="text-sm flex-1">{m.displayName}</span>
                                <Input
                                  type="number"
                                  min={0}
                                  className="w-28 h-8"
                                  placeholder={expenseForm.splitType === "percentage" ? "%" : "0"}
                                  value={expenseForm.memberValues[m.id] ?? ""}
                                  onChange={(e) => setExpenseForm((f) => (f ? { ...f, memberValues: { ...f.memberValues, [m.id]: e.target.value } } : f))}
                                />
                              </>
                            )}
                          </div>
                        ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <Button size="sm" onClick={handleAddExpense} disabled={savingExpense}>
                      {savingExpense ? "Saving..." : "Save expense"}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setExpenseForm(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={balancesOpen} onOpenChange={setBalancesOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Balances{balancesForGroup ? ` - ${balancesForGroup.name}` : ""}</DialogTitle>
          </DialogHeader>
          {balancesError && (
            <Alert className="border-red-500/30 bg-red-500/10">
              <AlertDescription className="text-red-700 dark:text-red-300">{balancesError}</AlertDescription>
            </Alert>
          )}
          {settleError && (
            <Alert className="border-red-500/30 bg-red-500/10">
              <AlertDescription className="text-red-700 dark:text-red-300">{settleError}</AlertDescription>
            </Alert>
          )}
          {balancesLoading && <p className="text-sm text-muted-foreground">Loading...</p>}
          {balancesData && balancesForGroup && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                {balancesData.balances.length === 0 && <p className="text-sm text-muted-foreground">No expenses logged yet.</p>}
                {balancesData.balances.map((b) => (
                  <div key={b.groupMemberId} className="flex items-center justify-between p-2 rounded-lg bg-muted">
                    <span className="text-sm">
                      {b.displayName}
                      {!b.isActive && <span className="text-muted-foreground"> (removed)</span>}
                    </span>
                    <span className={`text-sm font-semibold ${b.net > 0 ? "text-green-600" : b.net < 0 ? "text-red-600" : "text-muted-foreground"}`}>
                      {b.net === 0
                        ? "Settled up"
                        : b.net > 0
                          ? `is owed ${formatMoney(b.net, getCurrencySymbol(balancesForGroup.currency), { exact: true })}`
                          : `owes ${formatMoney(Math.abs(b.net), getCurrencySymbol(balancesForGroup.currency), { exact: true })}`}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5 pt-2 border-t">
                <p className="text-sm font-medium">Suggested settlement</p>
                {balancesData.settlementPlan.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Everyone is settled up - no transfers needed.</p>
                ) : (
                  balancesData.settlementPlan.map((t, i) => {
                    const key = `${t.fromMemberId}-${t.toMemberId}`
                    return (
                      <div key={i} className="flex items-center gap-2 text-sm p-2 rounded-lg bg-muted">
                        <span>{t.fromDisplayName}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                        <span>{t.toDisplayName}</span>
                        <span className="font-semibold">
                          {formatMoney(t.amount, getCurrencySymbol(balancesForGroup.currency), { exact: true })}
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          className="ml-auto"
                          disabled={settlingKey === key}
                          onClick={() => handleSettleUp(t.fromMemberId, t.toMemberId, t.amount)}
                        >
                          {settlingKey === key ? "Recording..." : "Settle up"}
                        </Button>
                      </div>
                    )
                  })
                )}
              </div>

              <div className="space-y-1.5 pt-2 border-t">
                <p className="text-sm font-medium">Settlement history</p>
                {settlements.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No settlements recorded yet.</p>
                ) : (
                  settlements.map((s) => (
                    <div key={s.id} className="flex items-center gap-2 text-sm p-2 rounded-lg bg-muted">
                      <span>{balancesMemberName(s.fromMemberId)}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                      <span>{balancesMemberName(s.toMemberId)}</span>
                      <span className="font-semibold">
                        {formatMoney(s.amount, getCurrencySymbol(balancesForGroup.currency), { exact: true })}
                      </span>
                      <span className="text-xs text-muted-foreground">{new Date(s.settledAt).toLocaleDateString()}</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="ml-auto text-muted-foreground hover:text-red-600"
                        disabled={settlingKey === s.id}
                        onClick={() => handleRemoveSettlement(s)}
                      >
                        <X className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {scanReceiptFor && (
        <ReceiptSplitDialog
          group={scanReceiptFor}
          open={!!scanReceiptFor}
          onOpenChange={(open) => !open && setScanReceiptFor(null)}
          onCreated={() => {
          }}
        />
      )}
    </div>
  )
}
