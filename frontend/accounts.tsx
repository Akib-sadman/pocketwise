"use client"

import { useState, useEffect } from "react"
import { Wallet, Landmark, PiggyBank, CreditCard, Smartphone, TrendingUp, Plus, Pencil, Trash2, Scale, Loader2, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useAccounts, type Account, type AccountType } from "./contexts/account-context"
import { useAuth } from "./contexts/auth-context"
import { useExpense } from "./contexts/expense-context"
import { toast } from "@/hooks/use-toast"
import { ReconciliationPanel } from "./components/money/reconciliation-panel"
import { CURRENCIES } from "./lib/currencies"
import { getCurrencySymbol } from "./lib/currency"
import { fetchExchangeRate } from "./lib/exchange-rate-client"
import { hoverLift } from "@/lib/motion"
import { cn } from "@/lib/utils"

const ACCOUNT_TYPES: { value: AccountType; label: string; icon: typeof Wallet }[] = [
  { value: "cash", label: "Cash", icon: Wallet },
  { value: "bank", label: "Bank", icon: Landmark },
  { value: "savings", label: "Savings", icon: PiggyBank },
  { value: "credit_card", label: "Credit Card", icon: CreditCard },
  { value: "mobile_wallet", label: "Mobile Wallet", icon: Smartphone },
  { value: "investment", label: "Investment", icon: TrendingUp },
]

function errorMessage(err: unknown, fallback: string) {
  return (err as { error?: string })?.error || fallback
}

export default function Accounts() {
  const { state, refreshAccounts, createAccount, updateAccount, deleteAccount } = useAccounts()
  const { state: authState } = useAuth()
  const { state: expenseState } = useExpense()
  const currencySymbol = getCurrencySymbol(authState.user?.preferences?.currency)

  const baseCurrency = authState.user?.preferences?.currency || "BDT"

  const [isAddOpen, setIsAddOpen] = useState(false)
  const [name, setName] = useState("")
  const [type, setType] = useState<AccountType>("cash")
  const [currency, setCurrency] = useState(baseCurrency)
  const [startingBalance, setStartingBalance] = useState("")
  const [submitting, setSubmitting] = useState(false)

  const [editing, setEditing] = useState<Account | null>(null)
  const [editName, setEditName] = useState("")
  const [editType, setEditType] = useState<AccountType>("cash")
  const [editCurrency, setEditCurrency] = useState(baseCurrency)
  const [editStartingBalance, setEditStartingBalance] = useState("")
  const [savingEdit, setSavingEdit] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState<Account | null>(null)
  const [reconcilingAccount, setReconcilingAccount] = useState<Account | null>(null)

  const activeAccounts = state.accounts.filter((a) => a.isActive)
  const rawTotalBalance = activeAccounts.reduce((sum, a) => sum + a.balance, 0)

  const foreignCurrencies = Array.from(new Set(activeAccounts.map((a) => a.currency).filter((c) => c && c !== baseCurrency)))
  const [convertedTotal, setConvertedTotal] = useState<number | null>(null)
  const [conversionError, setConversionError] = useState(false)

  useEffect(() => {
    if (foreignCurrencies.length === 0) {
      setConvertedTotal(null)
      setConversionError(false)
      return
    }
    let cancelled = false
    setConversionError(false)
    Promise.all(foreignCurrencies.map((c) => fetchExchangeRate(c, baseCurrency).then((r) => [c, r.rate] as const)))
      .then((pairs) => {
        if (cancelled) return
        const rateByCurrency = new Map(pairs)
        const total = activeAccounts.reduce((sum, a) => {
          const rate = a.currency === baseCurrency || !rateByCurrency.has(a.currency) ? 1 : rateByCurrency.get(a.currency)!
          return sum + a.balance * rate
        }, 0)
        setConvertedTotal(total)
      })
      .catch(() => {
        if (!cancelled) setConversionError(true)
      })
    return () => {
      cancelled = true
    }
  }, [foreignCurrencies.join(","), baseCurrency, activeAccounts.map((a) => `${a.id}:${a.currency}:${a.balance}`).join(",")])

  const displayedTotal = convertedTotal ?? rawTotalBalance

  const deleteTargetHasTransactions = deleteTarget
    ? expenseState.expenses.some((e) => e.accountId === deleteTarget.id || e.transferAccountId === deleteTarget.id)
    : false

  const handleCreate = async () => {
    if (!name.trim()) return
    setSubmitting(true)
    const result = await createAccount({ name: name.trim(), type, currency, startingBalance: Number(startingBalance) || 0 })
    setSubmitting(false)
    if (result.success) {
      setName("")
      setType("cash")
      setCurrency(baseCurrency)
      setStartingBalance("")
      setIsAddOpen(false)
      toast({ title: "Account created" })
    } else {
      toast({ title: "Could not create account", description: errorMessage(result, ""), variant: "destructive" })
    }
  }

  const openEdit = (account: Account) => {
    setEditing(account)
    setEditName(account.name)
    setEditType(account.type)
    setEditCurrency(account.currency)
    setEditStartingBalance(String(account.startingBalance))
  }

  const handleSaveEdit = async () => {
    if (!editing) return
    setSavingEdit(true)
    const result = await updateAccount(editing.id, { name: editName.trim(), type: editType, currency: editCurrency, startingBalance: Number(editStartingBalance) || 0 })
    setSavingEdit(false)
    if (result.success) {
      setEditing(null)
      toast({ title: "Account updated" })
    } else {
      toast({ title: "Could not update account", description: errorMessage(result, ""), variant: "destructive" })
    }
  }

  const handleToggleActive = async (account: Account) => {
    const result = await updateAccount(account.id, { isActive: !account.isActive })
    if (!result.success) toast({ title: "Could not update account", description: errorMessage(result, ""), variant: "destructive" })
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    const result = await deleteAccount(deleteTarget.id)
    setDeleteTarget(null)
    if (!result.success) toast({ title: "Could not delete account", description: errorMessage(result, ""), variant: "destructive" })
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-muted-foreground">
            Total balance across active accounts: {currencySymbol}{displayedTotal.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </p>
          {conversionError && (
            <p className="text-xs text-amber-600">
              Couldn&apos;t fetch a live rate for one or more accounts - this total is unconverted and may be inaccurate.
            </p>
          )}
        </div>
        <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
          <DialogTrigger asChild>
            <Button className="bg-primary hover:bg-primary/90">
              <Plus className="w-4 h-4 mr-2" />
              New Account
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New Account</DialogTitle>
              <DialogDescription>Track a cash, bank, savings, credit card, mobile wallet, or investment account.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Main Wallet" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="account-type">Type</Label>
                <Select value={type} onValueChange={(v) => setType(v as AccountType)}>
                  <SelectTrigger id="account-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACCOUNT_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="account-currency">Currency</Label>
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger id="account-currency">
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
                {currency !== baseCurrency && (
                  <p className="text-xs text-muted-foreground">
                    Different from your base currency ({baseCurrency}) - the total balance figure converts this account using a live rate.
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Starting balance</Label>
                <Input type="number" value={startingBalance} onChange={(e) => setStartingBalance(e.target.value)} placeholder="0" />
                <p className="text-xs text-muted-foreground">The balance before you started tracking transactions here - not the current balance.</p>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={handleCreate} disabled={submitting || !name.trim()}>
                {submitting ? "Creating..." : "Create account"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {}
      {state.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-12 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading accounts...
        </div>
      ) : state.loadError ? (
        <Card>
          <CardContent className="py-12 text-center space-y-4">
            <AlertTriangle className="w-10 h-10 text-destructive mx-auto" />
            <div>
              <h3 className="font-semibold">Couldn&apos;t load your accounts</h3>
              <p className="text-muted-foreground text-sm">{state.loadError}</p>
            </div>
            <Button onClick={() => refreshAccounts()} variant="outline">
              Try Again
            </Button>
          </CardContent>
        </Card>
      ) : state.accounts.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              No accounts yet. Add one to start tracking balances across cash, bank, and cards.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {state.accounts.map((account) => {
              const meta = ACCOUNT_TYPES.find((t) => t.value === account.type)
              const Icon = meta?.icon || Wallet
              return (
                <Card key={account.id} className={cn(hoverLift, !account.isActive && "opacity-60")}>
                  <CardHeader className="flex flex-row items-start justify-between space-y-0">
                    <div className="flex items-center gap-2">
                      <Icon className="w-5 h-5 text-primary" />
                      <div>
                        <CardTitle className="text-base">{account.name}</CardTitle>
                        <CardDescription>
                          {meta?.label}
                          {account.currency !== baseCurrency && ` · ${account.currency}`}
                        </CardDescription>
                      </div>
                    </div>
                    {!account.isActive ? <Badge variant="outline">Archived</Badge> : null}
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {}
                    <div className={`text-2xl font-bold ${account.balance < 0 ? "text-red-500" : ""}`}>
                      {getCurrencySymbol(account.currency)}
                      {account.balance.toLocaleString()}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" onClick={() => openEdit(account)}>
                        <Pencil className="w-3.5 h-3.5 mr-1" /> Edit
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => handleToggleActive(account)}>
                        {account.isActive ? "Archive" : "Reactivate"}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setReconcilingAccount(account)}>
                        <Scale className="w-3.5 h-3.5 mr-1" /> Reconcile
                      </Button>
                      <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-600" onClick={() => setDeleteTarget(account)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Account</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Name</Label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-account-type">Type</Label>
              <Select value={editType} onValueChange={(v) => setEditType(v as AccountType)}>
                <SelectTrigger id="edit-account-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACCOUNT_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-account-currency">Currency</Label>
              <Select value={editCurrency} onValueChange={setEditCurrency}>
                <SelectTrigger id="edit-account-currency">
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
              <Label>Starting balance</Label>
              <Input type="number" value={editStartingBalance} onChange={(e) => setEditStartingBalance(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSaveEdit} disabled={savingEdit || !editName.trim()}>
              {savingEdit ? "Saving..." : "Save changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!reconcilingAccount} onOpenChange={(open) => !open && setReconcilingAccount(null)}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Reconcile {reconcilingAccount?.name}</DialogTitle>
            <DialogDescription>Compare this account's recorded balance against a real-world statement.</DialogDescription>
          </DialogHeader>
          {reconcilingAccount && <ReconciliationPanel account={reconcilingAccount} currencySymbol={currencySymbol} />}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{deleteTarget?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes the account itself. Past transactions through it are kept, just without an account reference. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {}
          {deleteTargetHasTransactions && (
            <div className="text-sm bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 rounded-lg p-3">
              This account has past transactions. Consider archiving it instead - it stays out of your active accounts and totals, but its transaction history stays fully intact and attributed.
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            {deleteTargetHasTransactions && (
              <Button
                variant="outline"
                onClick={() => {
                  if (deleteTarget) handleToggleActive(deleteTarget)
                  setDeleteTarget(null)
                }}
              >
                Archive instead
              </Button>
            )}
            <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700">
              {deleteTargetHasTransactions ? "Delete anyway" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
