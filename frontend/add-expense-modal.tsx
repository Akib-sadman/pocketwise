"use client"

import type React from "react"

import { useEffect, useState } from "react"
import Link from "next/link"
import { CalendarIcon, Plus, ScanLine, RefreshCw, ChevronDown, ArrowDownCircle, ArrowUpCircle, ArrowLeftRight, Undo2 } from "lucide-react"
import { format } from "date-fns"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import { cn } from "@/lib/utils"
import { useExpense, type TransactionType } from "./contexts/expense-context"
import { useHousehold } from "./contexts/household-context"
import { useAccounts } from "./contexts/account-context"
import { useAuth } from "./contexts/auth-context"
import { CATEGORIES as categories, PAYMENT_METHODS, INCOME_CATEGORY, INCOME_SOURCES } from "@/lib/categories"
import { CURRENCIES } from "./lib/currencies"
import { getCurrencySymbol } from "./lib/currency"
import { fetchExchangeRate } from "./lib/exchange-rate-client"
import { toast } from "@/hooks/use-toast"
import { suggestCategory } from "@/lib/category-suggestions"
import { formatMoney } from "./lib/currency"
import { calendarDateToUtcNoon, todayYmd } from "./lib/dates"

const TRANSACTION_TYPES: { value: TransactionType; label: string; icon: typeof Plus }[] = [
  { value: "expense", label: "Expense", icon: ArrowDownCircle },
  { value: "income", label: "Income", icon: ArrowUpCircle },
  { value: "transfer", label: "Transfer", icon: ArrowLeftRight },
  { value: "refund", label: "Refund", icon: Undo2 },
]

// "Vendor" only makes sense for spending, so the counterparty field is
// relabelled per type. Transfers don't need one at all.
const COUNTERPARTY: Record<TransactionType, { label: string; placeholder: string; description: string }> = {
  expense: { label: "Paid to", placeholder: "Store, business, or person", description: "Record money you spent." },
  income: { label: "Received from", placeholder: "Employer, client, or sender", description: "Record money you received." },
  transfer: { label: "Description", placeholder: "e.g. Move to savings", description: "Move money between your own accounts." },
  refund: { label: "Refunded by", placeholder: "Store or business", description: "Record money returned to you for a purchase." },
}

interface AddExpenseModalProps {
  trigger?: React.ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
  defaultType?: TransactionType
}

export default function AddExpenseModal({ trigger, open, onOpenChange, defaultType }: AddExpenseModalProps) {
  const [date, setDate] = useState<Date>(new Date())
  const [vendor, setVendor] = useState("")
  const [amount, setAmount] = useState("")
  const [category, setCategory] = useState("")
  const [notes, setNotes] = useState("")
  const [householdId, setHouseholdId] = useState<string>("")
  const [type, setType] = useState<TransactionType>("expense")

  useEffect(() => {
    if (open && defaultType) setType(defaultType)
  }, [open, defaultType])
  const [accountId, setAccountId] = useState<string>("")
  const [transferAccountId, setTransferAccountId] = useState<string>("")
  const [paymentMethod, setPaymentMethod] = useState<string>("")
  const [subcategory, setSubcategory] = useState<string>("")
  const [tagsInput, setTagsInput] = useState<string>("")
  const { state: householdState } = useHousehold()
  const { state: accountState, refreshAccounts } = useAccounts()
  const { state: authState } = useAuth()

  const { addExpense, state: expenseState } = useExpense()
  const [description, setDescription] = useState("")
  const [categoryTouched, setCategoryTouched] = useState(false)
  const [suggested, setSuggested] = useState(false)

  const [isForeignCurrency, setIsForeignCurrency] = useState(false)
  const [originalCurrency, setOriginalCurrency] = useState("")
  const [originalAmount, setOriginalAmount] = useState("")
  const [exchangeRate, setExchangeRate] = useState("")
  const [rateSource, setRateSource] = useState<"manual" | "automatic">("manual")
  const [fetchingRate, setFetchingRate] = useState(false)
  const [rateFetchError, setRateFetchError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const baseCurrency = authState.user?.preferences?.currency || "BDT"
  const selectedAccount = accountState.accounts.find((a) => a.id === accountId)
  const targetCurrency = selectedAccount?.currency || baseCurrency
  const computedAmount =
    originalAmount && exchangeRate ? (Number.parseFloat(originalAmount) * Number.parseFloat(exchangeRate)).toFixed(2) : ""

  useEffect(() => {
    if (open) {
      setIsForeignCurrency(false)
      setOriginalCurrency("")
      setOriginalAmount("")
      setExchangeRate("")
      setRateFetchError(null)
      setRateSource((authState.user?.preferences?.exchangeRatePreference as "manual" | "automatic") || "manual")
    }
  }, [open])

  // Remember the account and payment method used last, since people rarely change them.
  useEffect(() => {
    if (!open) return
    try {
      const last = JSON.parse(localStorage.getItem("addExpense:last") || "{}")
      if (last.accountId && accountState.accounts.some((a) => a.id === last.accountId && a.isActive)) setAccountId(last.accountId)
      if (last.paymentMethod) setPaymentMethod(last.paymentMethod)
    } catch {}
  }, [open, accountState.accounts])

  const recentVendors = Array.from(
    new Map(
      [...expenseState.expenses]
        .filter((e) => e.type === "expense" && e.vendor)
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .map((e) => [e.vendor.trim().toLowerCase(), e.vendor.trim()] as const)
    ).values()
  ).slice(0, 30)

  const handleVendorChange = (value: string) => {
    setVendor(value)
    if (categoryTouched || !(type === "expense" || type === "refund")) return
    const guess = suggestCategory(value, expenseState.expenses)
    if (guess) {
      setCategory(guess)
      setSubcategory("")
      setSuggested(true)
    } else if (suggested) {
      setCategory("")
      setSuggested(false)
    }
  }

  useEffect(() => {
    if (isForeignCurrency) setAmount(computedAmount)
  }, [isForeignCurrency, computedAmount])

  const fetchRate = async () => {
    if (!originalCurrency || originalCurrency === targetCurrency) return
    setFetchingRate(true)
    setRateFetchError(null)
    try {
      const result = await fetchExchangeRate(originalCurrency, targetCurrency)
      setExchangeRate(String(result.rate))
    } catch {
      setRateFetchError("Couldn't fetch a live rate - enter it manually.")
    } finally {
      setFetchingRate(false)
    }
  }

  useEffect(() => {
    if (isForeignCurrency && rateSource === "automatic" && originalCurrency && originalCurrency !== targetCurrency) {
      fetchRate()
    }
  }, [isForeignCurrency, rateSource, originalCurrency, targetCurrency])

  const selectedCategoryData = categories.find((cat) => cat.value === category)
  const selectedIncomeSource = INCOME_SOURCES.find((s) => s.value === subcategory)
  const usesSpendingCategory = type === "expense" || type === "refund"
  const counterparty = COUNTERPARTY[type]
  const typeLabel = TRANSACTION_TYPES.find((t) => t.value === type)?.label || "Expense"
  const categoryLabel = usesSpendingCategory ? selectedCategoryData?.label : type === "income" ? selectedIncomeSource?.label : undefined
  const defaultDescription = categoryLabel ? `${categoryLabel} ${typeLabel.toLowerCase()}` : typeLabel
  const activeAccounts = accountState.accounts.filter((a) => a.isActive)
  const hasExtraDetails = !!(paymentMethod || tagsInput || notes || householdId || isForeignCurrency)
  const [showMore, setShowMore] = useState(false)

  const resetForm = () => {
    setVendor("")
    setAmount("")
    setCategory("")
    setNotes("")
    setDescription("")
    setCategoryTouched(false)
    setSuggested(false)
    setHouseholdId("")
    setType("expense")
    setAccountId("")
    setTransferAccountId("")
    setPaymentMethod("")
    setSubcategory("")
    setTagsInput("")
    setShowMore(false)
  }

  const canSubmit =
    !isSubmitting &&
    !!amount &&
    (type === "transfer" || !!vendor.trim()) &&
    (!usesSpendingCategory || !!category) &&
    !(type === "transfer" && (!accountId || !transferAccountId || transferAccountId === accountId)) &&
    !(isForeignCurrency && type !== "transfer" && (!originalCurrency || !originalAmount || !exchangeRate))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setIsSubmitting(true)

    const expenseData = {
      date: calendarDateToUtcNoon(date),
      vendor: vendor.trim() || (type === "transfer" ? "Transfer" : ""),
      category: usesSpendingCategory ? category : INCOME_CATEGORY,
      amount: Number.parseFloat(amount),
      type,
      accountId: accountId || undefined,
      transferAccountId: type === "transfer" ? transferAccountId || undefined : undefined,
      paymentMethod: type === "transfer" ? undefined : paymentMethod || undefined,
      subcategory: type === "transfer" ? undefined : subcategory || undefined,
      tags: tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      description: description.trim() || notes || defaultDescription,
      notes,
      householdId: householdId || undefined,
      ...(isForeignCurrency && type !== "transfer"
        ? {
            originalCurrency,
            originalAmount: Number.parseFloat(originalAmount),
            exchangeRate: Number.parseFloat(exchangeRate),
            rateDate: todayYmd(),
            rateSource,
          }
        : {}),
    }

    try {
      const result = await addExpense(expenseData)
      if (!result.success) {
        toast({ title: "Could not add transaction", description: result.error, variant: "destructive" })
        return
      }
      if (expenseData.accountId || expenseData.transferAccountId) refreshAccounts().catch(() => {})
      try {
        localStorage.setItem("addExpense:last", JSON.stringify({ accountId: expenseData.accountId, paymentMethod: expenseData.paymentMethod }))
      } catch {}

      resetForm()
      onOpenChange?.(false)

      toast({
        title: `${typeLabel} added ✅`,
        description: `${categoryLabel || typeLabel} for ${formatMoney(Number(amount), getCurrencySymbol(targetCurrency), { exact: true })} has been added.`,
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleCancel = () => {
    resetForm()
    onOpenChange?.(false)
  }

  const handleCategoryChange = (value: string) => {
    setCategoryTouched(true)
    setSuggested(false)
    setCategory(value)
    setSubcategory("")
  }

  const handleTypeChange = (next: TransactionType) => {
    // Income sources and spending subcategories don't overlap, so a
    // subcategory picked under one type is meaningless under another.
    if ((next === "income") !== (type === "income")) setSubcategory("")
    setType(next)
  }


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="sm:max-w-[500px] max-h-[92dvh] overflow-y-auto p-4 sm:p-6 gap-3 sm:gap-4">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2">
            <Plus className="w-5 h-5 text-primary" />
            Add {typeLabel}
          </DialogTitle>
          <DialogDescription>{counterparty.description}</DialogDescription>
        </DialogHeader>

        <div role="radiogroup" aria-label="Transaction type" className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
          {TRANSACTION_TYPES.map((t) => {
            const Icon = t.icon
            const selected = t.value === type
            return (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => handleTypeChange(t.value)}
                className={cn(
                  "flex flex-col sm:flex-row items-center justify-center gap-1 rounded-md px-1 py-1.5 text-xs sm:text-sm font-medium transition-colors",
                  selected ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                {t.label}
              </button>
            )
          })}
        </div>

        {type === "expense" && (
          <Link
            href="/receipt-review"
            onClick={() => onOpenChange?.(false)}
            className="flex items-center gap-2 text-sm text-primary hover:text-primary hover:underline"
          >
            <ScanLine className="w-4 h-4" />
            Have a receipt photo? Scan it instead
          </Link>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="amount">Amount ({targetCurrency}) *</Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground font-medium">{getCurrencySymbol(targetCurrency)}</span>
              <Input
                id="amount"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="pl-8 text-lg font-medium"
                readOnly={isForeignCurrency}
                required
              />
            </div>
            {isForeignCurrency && (
              <p className="text-xs text-muted-foreground">Computed from the original amount and exchange rate below.</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="vendor">
              {counterparty.label} {type === "transfer" ? <span className="text-muted-foreground font-normal">(optional)</span> : "*"}
            </Label>
            <Input
              id="vendor"
              placeholder={counterparty.placeholder}
              value={vendor}
              onChange={(e) => handleVendorChange(e.target.value)}
              required={type !== "transfer"}
              list="recent-vendors"
              autoComplete="off"
            />
            <datalist id="recent-vendors">
              {recentVendors.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">
              Description <span className="text-muted-foreground font-normal">(optional)</span>
            </Label>
            <Input
              id="description"
              placeholder={type === "transfer" ? "What is this transfer for?" : "What was it for? e.g. Team lunch"}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={200}
            />
          </div>

          <div className="space-y-2">
            <Label>Date *</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn("w-full justify-start text-left font-normal", !date && "text-muted-foreground")}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {date ? format(date, "PPP") : <span>Pick a date</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" selected={date} onSelect={(date) => date && setDate(date)} initialFocus />
              </PopoverContent>
            </Popover>
          </div>

          {usesSpendingCategory && (
            <div className={cn("grid gap-4", selectedCategoryData && selectedCategoryData.subcategories.length > 1 && "sm:grid-cols-2")}>
              <div className="space-y-2">
                <Label htmlFor="category" className="flex items-center gap-2">
                  Category *
                  {suggested && <span className="text-[11px] font-normal text-primary">Suggested from payee</span>}
                </Label>
                <Select value={category} onValueChange={handleCategoryChange} required>
                  <SelectTrigger id="category">
                    <SelectValue placeholder="Select a category">
                      {selectedCategoryData && (
                        <div className="flex items-center gap-2">
                          <span>{selectedCategoryData.icon}</span>
                          <span>{selectedCategoryData.label}</span>
                        </div>
                      )}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((cat) => (
                      <SelectItem key={cat.value} value={cat.value}>
                        <div className="flex items-center gap-2">
                          <span>{cat.icon}</span>
                          <span>{cat.label}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedCategoryData && selectedCategoryData.subcategories.length > 1 && (
                <div className="space-y-2">
                  <Label htmlFor="subcategory">Subcategory</Label>
                  <Select value={subcategory || "none"} onValueChange={(v) => setSubcategory(v === "none" ? "" : v)}>
                    <SelectTrigger id="subcategory">
                      <SelectValue placeholder="No subcategory" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No subcategory</SelectItem>
                      {selectedCategoryData.subcategories.map((sub) => (
                        <SelectItem key={sub.value} value={sub.value}>{sub.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          )}

          {type === "income" && (
            <div className="space-y-2">
              <Label htmlFor="income-source">Source</Label>
              <Select value={subcategory || "none"} onValueChange={(v) => setSubcategory(v === "none" ? "" : v)}>
                <SelectTrigger id="income-source">
                  <SelectValue placeholder="Not specified" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not specified</SelectItem>
                  {INCOME_SOURCES.map((src) => (
                    <SelectItem key={src.value} value={src.value}>
                      <div className="flex items-center gap-2">
                        <span>{src.icon}</span>
                        <span>{src.label}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {activeAccounts.length > 0 && (
            <div className={cn("grid gap-4", type === "transfer" && "sm:grid-cols-2")}>
              <div className="space-y-2">
                <Label htmlFor="account">
                  {type === "transfer" ? "From account *" : type === "income" || type === "refund" ? "Into account" : "Account"}
                </Label>
                <Select value={accountId || "none"} onValueChange={(v) => setAccountId(v === "none" ? "" : v)}>
                  <SelectTrigger id="account">
                    <SelectValue placeholder="No account" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No account</SelectItem>
                    {activeAccounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {type === "transfer" && (
                <div className="space-y-2">
                  <Label htmlFor="transfer-account">To account *</Label>
                  <Select value={transferAccountId} onValueChange={setTransferAccountId} required>
                    <SelectTrigger id="transfer-account">
                      <SelectValue placeholder="Select destination" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeAccounts.filter((a) => a.id !== accountId).map((a) => (
                        <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          )}

          {type === "transfer" && activeAccounts.length < 2 && (
            <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
              Transfers move money between two of your accounts.{" "}
              <Link href="/insights?tab=accounts" onClick={() => onOpenChange?.(false)} className="text-primary hover:underline">
                Add an account
              </Link>{" "}
              to record one.
            </p>
          )}

          <div className="rounded-lg border">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              aria-expanded={showMore}
              aria-controls="more-details"
              className="flex w-full items-center justify-between px-3 py-2.5 text-sm font-medium"
            >
              <span>
                More details
                <span className="ml-1 font-normal text-muted-foreground">
                  {hasExtraDetails && !showMore ? "· added" : type === "transfer" ? "(notes, sharing)" : "(payment, tags, notes…)"}
                </span>
              </span>
              <ChevronDown className={cn("w-4 h-4 transition-transform", showMore && "rotate-180")} aria-hidden="true" />
            </button>

            {showMore && (
              <div id="more-details" className="space-y-4 border-t p-3">
                {type !== "transfer" && (
                  <div className="space-y-2">
                    <Label htmlFor="payment-method">Payment Method</Label>
                    <Select value={paymentMethod || "none"} onValueChange={(v) => setPaymentMethod(v === "none" ? "" : v)}>
                      <SelectTrigger id="payment-method">
                        <SelectValue placeholder="Not specified" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Not specified</SelectItem>
                        {PAYMENT_METHODS.map((pm) => (
                          <SelectItem key={pm.value} value={pm.value}>{pm.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="tags">Tags (comma-separated)</Label>
                  <Input
                    id="tags"
                    placeholder="e.g. work-trip, reimbursable"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                  />
                </div>

                {type !== "transfer" && (
                  <div className="space-y-3 rounded-lg border p-3">
                    <div className="flex items-center gap-2">
                      <Checkbox id="foreign-currency" checked={isForeignCurrency} onCheckedChange={(v) => setIsForeignCurrency(v === true)} />
                      <Label htmlFor="foreign-currency" className="font-normal cursor-pointer">
                        {type === "income" ? "Received" : "Paid"} in a different currency than {targetCurrency}
                      </Label>
                    </div>
                    {isForeignCurrency && (
                      <div className="space-y-3 sm:pl-6">
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-2">
                            <Label htmlFor="original-currency">Original currency</Label>
                            <Select value={originalCurrency} onValueChange={setOriginalCurrency}>
                              <SelectTrigger id="original-currency">
                                <SelectValue placeholder="Select" />
                              </SelectTrigger>
                              <SelectContent>
                                {CURRENCIES.filter((c) => c.value !== targetCurrency).map((c) => (
                                  <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="original-amount">Original amount</Label>
                            <Input id="original-amount" type="number" inputMode="decimal" value={originalAmount} onChange={(e) => setOriginalAmount(e.target.value)} placeholder="0.00" />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="exchange-rate">Exchange rate (1 {originalCurrency || "?"} = ? {targetCurrency})</Label>
                          <div className="flex gap-2">
                            <Input id="exchange-rate" type="number" inputMode="decimal" step="any" value={exchangeRate} onChange={(e) => setExchangeRate(e.target.value)} placeholder="0.00" />
                            <Button type="button" variant="outline" size="icon" onClick={fetchRate} disabled={!originalCurrency || fetchingRate} title="Fetch live rate" aria-label="Fetch live rate">
                              <RefreshCw className={`w-4 h-4 ${fetchingRate ? "animate-spin" : ""}`} />
                            </Button>
                          </div>
                          {rateFetchError && <p className="text-xs text-destructive">{rateFetchError}</p>}
                        </div>
                        {computedAmount && (
                          <p className="text-sm text-muted-foreground">
                            ≈ {getCurrencySymbol(targetCurrency)}{Number(computedAmount).toLocaleString()} in {targetCurrency}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {householdState.households.length > 0 && (
                  <div className="space-y-2">
                    <Label htmlFor="household">Share with</Label>
                    <Select value={householdId || "personal"} onValueChange={(v) => setHouseholdId(v === "personal" ? "" : v)}>
                      <SelectTrigger id="household">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="personal">Just me (private)</SelectItem>
                        {householdState.households.map((h) => (
                          <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="notes">Notes</Label>
                  <Textarea
                    id="notes"
                    placeholder="Add any additional details..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="min-h-[80px] resize-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="sticky -bottom-4 sm:-bottom-6 -mx-4 sm:-mx-6 flex gap-3 border-t bg-background px-4 sm:px-6 py-3">
            <Button type="button" variant="outline" onClick={handleCancel} className="flex-1">
              Cancel
            </Button>
            <Button
              type="submit"
              className="flex-1 bg-primary hover:bg-primary/90"
              disabled={!canSubmit}
            >
              <Plus className="w-4 h-4 mr-2" />
              {isSubmitting ? "Adding..." : `Add ${typeLabel}`}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
