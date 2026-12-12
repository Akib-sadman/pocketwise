"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { vendorPrefix } from "./lib/transaction-label"
import { format } from "date-fns"
import { CalendarIcon, Search, Edit, Trash2, Filter, ChevronLeft, ChevronRight, ChevronDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { pressScale } from "@/lib/motion"
import { useExpense, type TransactionType } from "./contexts/expense-context"
import { useAuth } from "./contexts/auth-context"
import { useAccounts } from "./contexts/account-context"
import { useHousehold } from "./contexts/household-context"
import { CATEGORIES, PAYMENT_METHODS, INCOME_CATEGORY, INCOME_SOURCES, getCategory, getSubcategoryLabel, categoryColor } from "@/lib/categories"
import { getCurrencySymbol } from "./lib/currency"
import { toast } from "@/hooks/use-toast"
import { utcDayStart, utcDayEnd, ymdToUtcNoon } from "./lib/dates"

const categories = [{ value: "all", label: "All Categories" }, ...CATEGORIES.map((c) => ({ value: c.value, label: c.label }))]

const TYPE_FILTERS: { value: "all" | TransactionType; label: string }[] = [
  { value: "all", label: "All types" },
  { value: "expense", label: "Expenses" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfers" },
  { value: "refund", label: "Refunds" },
]

const TYPE_LABELS: Record<string, string> = { expense: "Expense", income: "Income", transfer: "Transfer", refund: "Refund" }

function amountPrefix(type?: string) {
  return type === "income" || type === "refund" ? "+" : type === "transfer" ? "" : "−"
}

function amountClass(type?: string) {
  return type === "income" || type === "refund" ? "text-emerald-600 dark:text-emerald-400" : ""
}

export default function ExpenseHistory() {
  const { updateExpense, deleteExpense, searchExpenses } = useExpense()
  const { state: accountState, refreshAccounts } = useAccounts()
  const { state: authState } = useAuth()
  const { state: householdState } = useHousehold()
  const householdNameById = new Map(householdState.households.map((h) => [h.id, h.name]))
  const currencySymbol = getCurrencySymbol(authState.user?.preferences.currency)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("all")
  const [selectedSubcategory, setSelectedSubcategory] = useState("all")
  const [selectedType, setSelectedType] = useState<"all" | TransactionType>("all")
  const [showFilters, setShowFilters] = useState(false)
  const [selectedAccountId, setSelectedAccountId] = useState("all")
  const [tagsFilter, setTagsFilter] = useState("")
  const [minAmount, setMinAmount] = useState("")
  const [maxAmount, setMaxAmount] = useState("")
  const [dateFrom, setDateFrom] = useState<Date>()
  const [dateTo, setDateTo] = useState<Date>()
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 10

  const [expenses, setExpenses] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const requestIdRef = useRef(0)

  const runSearch = useCallback(async () => {
    const requestId = ++requestIdRef.current
    setIsLoading(true)
    const result = await searchExpenses({
      category: selectedCategory === "all" ? undefined : selectedCategory,
      subcategory: selectedSubcategory === "all" ? undefined : selectedSubcategory,
      type: selectedType === "all" ? undefined : selectedType,
      accountId: selectedAccountId === "all" ? undefined : selectedAccountId,
      search: searchTerm.trim() || undefined,
      dateFrom: dateFrom ? utcDayStart(dateFrom).toISOString() : undefined,
      dateTo: dateTo ? utcDayEnd(dateTo).toISOString() : undefined,
      minAmount: minAmount ? parseFloat(minAmount) : undefined,
      maxAmount: maxAmount ? parseFloat(maxAmount) : undefined,
      tags: tagsFilter.trim() || undefined,
    })
    if (requestId !== requestIdRef.current) return 
    setIsLoading(false)
    if (result.success) {
      setLoadError(null)
      setExpenses(result.data || [])
    } else {
      setExpenses([])
      setLoadError(result.error || "Could not load expenses.")
    }
    setCurrentPage(1)
  }, [searchTerm, selectedCategory, selectedSubcategory, selectedType, selectedAccountId, tagsFilter, minAmount, maxAmount, dateFrom, dateTo])

  useEffect(() => {
    const timeout = setTimeout(runSearch, 300)
    return () => clearTimeout(timeout)
  }, [runSearch])
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [expenseToDelete, setExpenseToDelete] = useState<any>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [editingExpense, setEditingExpense] = useState<any>(null)
  const [editForm, setEditForm] = useState({
    date: "",
    amount: "",
    category: "",
    type: "expense",
    accountId: "",
    paymentMethod: "",
    subcategory: "",
    tags: "",
    description: "",
    vendor: "",
    notes: "",
    householdId: ""
  })

  const getCategoryColor = categoryColor

  const getCategoryIcon = (category: string) => {
    const icons: Record<string, string> = {
      food: "🍽️",
      transport: "🚗",
      shopping: "🛍️",
      bills: "📄",
      entertainment: "🎬",
      healthcare: "🏥",
      education: "📚",
      travel: "✈️",
      groceries: "🛒",
      other: "📦",
    }
    return icons[category] || "📦"
  }

  const capitalizeFirstWord = (label: string) => {
    if (!label) return ""
    const trimmed = label.trim()
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
  }

  const filteredExpenses = expenses

  const totalPages = Math.ceil(filteredExpenses.length / itemsPerPage)
  const startIndex = (currentPage - 1) * itemsPerPage
  const paginatedExpenses = filteredExpenses.slice(startIndex, startIndex + itemsPerPage)

  // Subcategory options follow the other filters: a spending category's own
  // subcategories, or income sources when looking at income.
  const subcategoryOptions =
    selectedCategory !== "all"
      ? (getCategory(selectedCategory)?.subcategories || []).concat(
          selectedCategory === INCOME_CATEGORY && selectedType !== "expense" && selectedType !== "refund" ? INCOME_SOURCES : []
        )
      : selectedType === "income"
        ? INCOME_SOURCES
        : []
  const showSubcategoryFilter = subcategoryOptions.length > 1

  const handleCategoryFilterChange = (value: string) => {
    setSelectedCategory(value)
    setSelectedSubcategory("all")
  }

  const handleTypeFilterChange = (value: string) => {
    setSelectedType(value as "all" | TransactionType)
    setSelectedSubcategory("all")
  }

  const activeFilterCount = [
    selectedCategory !== "all",
    selectedSubcategory !== "all",
    selectedType !== "all",
    selectedAccountId !== "all",
    !!tagsFilter.trim(),
    !!minAmount,
    !!maxAmount,
    !!dateFrom,
    !!dateTo,
  ].filter(Boolean).length

  const clearFilters = () => {
    setSearchTerm("")
    setSelectedSubcategory("all")
    setSelectedType("all")
    setSelectedAccountId("all")
    setTagsFilter("")
    setMinAmount("")
    setMaxAmount("")
    setSelectedCategory("all")
    setDateFrom(undefined)
    setDateTo(undefined)
    setCurrentPage(1)
  }

  const loadExpenseIntoEditState = (expense: any) => {
    setEditingExpense(expense)
    setEditForm({
      date: new Date(expense.date).toISOString().split('T')[0],
      amount: expense.amount.toString(),
      category: expense.category,
      type: expense.type || "expense",
      accountId: expense.accountId || "",
      paymentMethod: expense.paymentMethod || "",
      subcategory: expense.subcategory || "",
      tags: (expense.tags || []).join(", "),
      description: expense.description,
      vendor: expense.vendor,
      notes: expense.notes || "",
      householdId: expense.householdId || ""
    })
  }

  const handleEdit = (expenseId: string) => {
    const expense = expenses.find((exp: any) => exp.id === expenseId)
    if (expense) {
      loadExpenseIntoEditState(expense)
      setEditDialogOpen(true)
    }
  }

  const handleEditFormChange = (field: string, value: string) => {
    setEditForm(prev => ({
      ...prev,
      [field]: value,
      ...(field === "category" ? { subcategory: "" } : {}),
      // Income is filed under "other" with a source as its subcategory, so
      // crossing into or out of income invalidates the current pair.
      ...(field === "type" && (value === "income") !== (prev.type === "income")
        ? { subcategory: "", ...(value === "income" ? { category: INCOME_CATEGORY } : {}) }
        : {}),
    }))
  }

  const handleSaveEdit = async () => {
    if (!editingExpense || isSaving) return
    setIsSaving(true)

    const updatedExpense = {
      ...editingExpense,
      date: ymdToUtcNoon(editForm.date),
      amount: parseFloat(editForm.amount),
      category: editForm.category,
      type: editForm.type,
      accountId: editForm.accountId || null,
      paymentMethod: editForm.paymentMethod || null,
      subcategory: editForm.subcategory || null,
      tags: editForm.tags.split(",").map((t) => t.trim()).filter(Boolean),
      description: editForm.description,
      vendor: editForm.vendor,
      notes: editForm.notes,
      householdId: editForm.householdId || null,
      expectedUpdatedAt: editingExpense.updatedAt,
    }

    try {
      const result = await updateExpense(editingExpense.id, updatedExpense)
      if (!result.success) {
        if (result.conflict && result.currentExpense) {
          loadExpenseIntoEditState(result.currentExpense)
        }
        toast({ title: "Could not save changes", description: result.error, variant: "destructive" })
        return
      }
      if (editingExpense.accountId || editForm.accountId) refreshAccounts().catch(() => {})
      runSearch()
      setEditDialogOpen(false)
      setEditingExpense(null)
      setEditForm({
        date: "",
        amount: "",
        category: "",
        type: "expense",
        accountId: "",
        paymentMethod: "",
        subcategory: "",
        tags: "",
        description: "",
        vendor: "",
        notes: "",
        householdId: ""
      })
    } finally {
      setIsSaving(false)
    }
  }

  const handleCancelEdit = () => {
    setEditDialogOpen(false)
    setEditingExpense(null)
    setEditForm({
      date: "",
      amount: "",
      category: "",
      type: "expense",
      accountId: "",
      paymentMethod: "",
      subcategory: "",
      tags: "",
      description: "",
      vendor: "",
      notes: "",
      householdId: ""
    })
  }

  const handleDelete = (expenseId: string) => {
    const expense = expenses.find((exp: any) => exp.id === expenseId)
    if (expense) {
      setExpenseToDelete(expense)
      setDeleteDialogOpen(true)
    }
  }

  const confirmDelete = async () => {
    if (!expenseToDelete || isDeleting) return
    setIsDeleting(true)
    try {
      const result = await deleteExpense(expenseToDelete.id)
      if (!result.success) {
        toast({ title: "Could not delete", description: result.error, variant: "destructive" })
        return
      }
      if (expenseToDelete.accountId || expenseToDelete.transferAccountId) refreshAccounts().catch(() => {})
      runSearch()
      setDeleteDialogOpen(false)
      setExpenseToDelete(null)
    } finally {
      setIsDeleting(false)
    }
  }

  const cancelDelete = () => {
    setDeleteDialogOpen(false)
    setExpenseToDelete(null)
  }

  return (
    <div className="space-y-6">
          <Card>
            <CardHeader className="hidden md:flex">
              <CardTitle className="flex items-center gap-2">
                <Filter className="w-5 h-5" />
                Filters
              </CardTitle>
              <CardDescription className="hidden md:block">Filter your transactions by type, category, subcategory, date, account, amount, tags, or search terms</CardDescription>
            </CardHeader>
            <CardContent className="pt-4 md:pt-0">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Label htmlFor="search" className="sr-only">Search</Label>
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
                  <Input
                    id="search"
                    placeholder="Search description or payee..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <Button
                  variant="outline"
                  className="md:hidden shrink-0"
                  onClick={() => setShowFilters((v) => !v)}
                  aria-expanded={showFilters}
                  aria-controls="history-filters"
                >
                  Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                  <ChevronDown className={cn("w-4 h-4 ml-1 transition-transform", showFilters && "rotate-180")} />
                </Button>
              </div>

              <div id="history-filters" className={cn("mt-4 grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4", showFilters ? "grid" : "hidden md:grid")}>
                <div className="col-span-2 sm:col-span-1 space-y-2">
                  <Label htmlFor="filter-type">Type</Label>
                  <Select value={selectedType} onValueChange={handleTypeFilterChange}>
                    <SelectTrigger id="filter-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TYPE_FILTERS.map((t) => (
                        <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="col-span-2 sm:col-span-1 space-y-2">
                  <Label htmlFor="filter-category">Category</Label>
                  <Select value={selectedCategory} onValueChange={handleCategoryFilterChange}>
                    <SelectTrigger id="filter-category">
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((category) => (
                        <SelectItem key={category.value} value={category.value}>
                          {category.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="col-span-2 sm:col-span-1 space-y-2">
                  <Label htmlFor="filter-subcategory">{selectedType === "income" ? "Source" : "Subcategory"}</Label>
                  <Select value={selectedSubcategory} onValueChange={setSelectedSubcategory} disabled={!showSubcategoryFilter}>
                    <SelectTrigger id="filter-subcategory">
                      <SelectValue placeholder={showSubcategoryFilter ? "All" : "Pick a category first"} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{showSubcategoryFilter ? "All subcategories" : "Pick a category first"}</SelectItem>
                      {subcategoryOptions.map((sub) => (
                        <SelectItem key={sub.value} value={sub.value}>{sub.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>From Date</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "w-full justify-start text-left font-normal",
                          !dateFrom && "text-muted-foreground",
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {dateFrom ? format(dateFrom, "PPP") : <span>Pick a date</span>}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar mode="single" selected={dateFrom} onSelect={setDateFrom} initialFocus />
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="space-y-2">
                  <Label>To Date</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn("w-full justify-start text-left font-normal", !dateTo && "text-muted-foreground")}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {dateTo ? format(dateTo, "PPP") : <span>Pick a date</span>}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar mode="single" selected={dateTo} onSelect={setDateTo} initialFocus />
                    </PopoverContent>
                  </Popover>
                </div>

                {accountState.accounts.length > 0 && (
                  <div className="col-span-2 sm:col-span-1 space-y-2">
                    <Label htmlFor="filter-account">Account</Label>
                    <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                      <SelectTrigger id="filter-account">
                        <SelectValue placeholder="All accounts" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Accounts</SelectItem>
                        {accountState.accounts.map((a) => (
                          <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="min-amount">Min Amount</Label>
                  <Input
                    id="min-amount"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={minAmount}
                    onChange={(e) => setMinAmount(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="max-amount">Max Amount</Label>
                  <Input
                    id="max-amount"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="No limit"
                    value={maxAmount}
                    onChange={(e) => setMaxAmount(e.target.value)}
                  />
                </div>

                <div className="col-span-2 sm:col-span-1 space-y-2">
                  <Label htmlFor="tags-filter">Tags (comma-separated, matches any)</Label>
                  <Input
                    id="tags-filter"
                    placeholder="e.g. work, travel"
                    value={tagsFilter}
                    onChange={(e) => setTagsFilter(e.target.value)}
                  />
                </div>
              </div>

              <div className={cn("justify-end mt-4", showFilters ? "flex" : "hidden md:flex")}>
                <Button variant="outline" onClick={clearFilters}>
                  Clear Filters
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                Results ({filteredExpenses.length})
              </CardTitle>
              <CardDescription>
                {filteredExpenses.length > 0
                  ? `Showing ${startIndex + 1}-${Math.min(startIndex + itemsPerPage, filteredExpenses.length)} of ${filteredExpenses.length}`
                  : "No transactions found matching your criteria"}
              </CardDescription>
            </CardHeader>
            <CardContent className="px-3 sm:px-6">
              {loadError && (
                <div className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
                  {loadError}
                </div>
              )}
              {filteredExpenses.length > 0 ? (
                <>
                  <ul className="md:hidden divide-y">
                    {paginatedExpenses.map((expense) => {
                      const subLabel = getSubcategoryLabel(expense.category, expense.subcategory)
                      return (
                        <li key={expense.id} className="flex items-center gap-3 py-3">
                          <div
                            className="flex h-10 w-10 shrink-0 items-center justify-center text-lg"
                            style={{ backgroundColor: `color-mix(in srgb, ${getCategoryColor(expense.category)} 16%, transparent)` }}
                            aria-hidden="true"
                          >
                            {expense.type === "income" ? INCOME_SOURCES.find((s) => s.value === expense.subcategory)?.icon || "💰" : getCategoryIcon(expense.category)}
                          </div>
                          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => handleEdit(expense.id)}>
                            <p className="truncate font-medium">{expense.vendor || expense.description}</p>
                            <p className="truncate text-xs text-muted-foreground">
                              {format(new Date(expense.date), "MMM d")} ·{" "}
                              {expense.type && expense.type !== "expense" ? TYPE_LABELS[expense.type] : capitalizeFirstWord(getCategory(expense.category)?.label || expense.category)}
                              {subLabel ? ` · ${subLabel}` : ""}
                              {expense.householdId ? ` · ${householdNameById.get(expense.householdId) || "Family"}` : ""}
                            </p>
                          </button>
                          <div className="flex flex-col items-end gap-0.5">
                            <span className={cn("font-semibold tabular-nums", amountClass(expense.type))}>
                              {amountPrefix(expense.type)}{currencySymbol}{expense.amount.toLocaleString()}
                            </span>
                            <Button variant="ghost" size="sm" className={cn("h-7 px-2 text-muted-foreground", pressScale)} onClick={() => handleDelete(expense.id)} aria-label={`Delete ${expense.vendor || "transaction"}`}>
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>

                  <Table className="hidden md:table">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedExpenses.map((expense) => {
                        const subLabel = getSubcategoryLabel(expense.category, expense.subcategory)
                        return (
                          <TableRow key={expense.id}>
                            <TableCell>{format(new Date(expense.date), "MMM dd, yyyy")}</TableCell>
                            <TableCell>
                              <div>
                                {expense.type === "income" || expense.type === "transfer"
                                  ? TYPE_LABELS[expense.type]
                                  : capitalizeFirstWord(getCategory(expense.category)?.label || expense.category)}
                              </div>
                              {subLabel && <div className="text-xs text-muted-foreground">{subLabel}</div>}
                            </TableCell>
                            <TableCell>
                              <div>{vendorPrefix(expense.vendor, expense.description) ? <span className="font-medium">{vendorPrefix(expense.vendor, expense.description)}</span> : null}{expense.description}</div>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {expense.type === "refund" && (
                                  <Badge variant="outline" className="text-[10px] font-normal">Refund</Badge>
                                )}
                                <Badge variant="outline" className="text-[10px] font-normal text-muted-foreground">
                                  {expense.householdId ? `Shared with ${householdNameById.get(expense.householdId) || "Family"}` : "Personal"}
                                </Badge>
                              </div>
                            </TableCell>
                            <TableCell className={cn("text-right tabular-nums", amountClass(expense.type))}>
                              {amountPrefix(expense.type)}{currencySymbol}{expense.amount.toLocaleString()}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button variant="ghost" size="sm" className={pressScale} onClick={() => handleEdit(expense.id)} aria-label="Edit">
                                <Edit className="w-4 h-4" />
                              </Button>
                              <Button variant="ghost" size="sm" className={pressScale} onClick={() => handleDelete(expense.id)} aria-label="Delete">
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between mt-4">
                      <p className="text-sm text-muted-foreground">
                        Page {currentPage} of {totalPages}
                      </p>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                          disabled={currentPage === 1}
                          aria-label="Previous page"
                        >
                          <ChevronLeft className="w-4 h-4 sm:mr-1" />
                          <span className="hidden sm:inline">Previous</span>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                          disabled={currentPage === totalPages}
                          aria-label="Next page"
                        >
                          <span className="hidden sm:inline">Next</span>
                          <ChevronRight className="w-4 h-4 sm:ml-1" />
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div>{isLoading ? "Loading transactions..." : loadError ? "" : "No transactions found"}</div>
              )}
            </CardContent>
          </Card>

      {}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Expense</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this expense? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {}
          {expenseToDelete && (
            <div className="mt-2 p-3 bg-muted rounded-lg">
              <div className="font-medium">{expenseToDelete.description}</div>
              <div className="text-sm text-muted-foreground">
                {capitalizeFirstWord(expenseToDelete.category)} • {currencySymbol}{expenseToDelete.amount.toLocaleString()}
              </div>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel onClick={cancelDelete} disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); confirmDelete() }}
              disabled={isDeleting}
              className="bg-red-600 hover:bg-red-700"
            >
              {isDeleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit {TYPE_LABELS[editForm.type] || "Transaction"}</DialogTitle>
            <DialogDescription>
              Update the details below. Click save when you're done.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-date">Date</Label>
                <Input
                  id="edit-date"
                  type="date"
                  value={editForm.date}
                  onChange={(e) => handleEditFormChange('date', e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-amount">Amount</Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground font-medium">{currencySymbol}</span>
                  <Input
                    id="edit-amount"
                    type="number"
                    step="0.01"
                    min="0"
                    value={editForm.amount}
                    onChange={(e) => handleEditFormChange('amount', e.target.value)}
                    className="pl-8"
                    placeholder="0.00"
                  />
                </div>
              </div>
            </div>
            {editForm.type === "income" ? (
              <div className="space-y-2">
                <Label htmlFor="edit-income-source">Source</Label>
                <Select value={editForm.subcategory || "none"} onValueChange={(value) => handleEditFormChange('subcategory', value === "none" ? "" : value)}>
                  <SelectTrigger id="edit-income-source">
                    <SelectValue placeholder="Not specified" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not specified</SelectItem>
                    {INCOME_SOURCES.map((src) => (
                      <SelectItem key={src.value} value={src.value}>{src.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : editForm.type === "transfer" ? null : (
              <>
            <div className="space-y-2">
              <Label htmlFor="edit-category">Category</Label>
              <Select value={editForm.category} onValueChange={(value) => handleEditFormChange('category', value)}>
                <SelectTrigger id="edit-category">
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((category) => (
                    <SelectItem key={category.value} value={category.value}>
                      {category.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {(() => {
              const subcategories = getCategory(editForm.category)?.subcategories || []
              if (subcategories.length === 0) return null
              return (
                <div className="space-y-2">
                  <Label htmlFor="edit-subcategory">Subcategory</Label>
                  <Select value={editForm.subcategory || "none"} onValueChange={(value) => handleEditFormChange('subcategory', value === "none" ? "" : value)}>
                    <SelectTrigger id="edit-subcategory">
                      {}
                      <SelectValue placeholder="No subcategory" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No subcategory</SelectItem>
                      {subcategories.map((sub) => (
                        <SelectItem key={sub.value} value={sub.value}>{sub.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )
            })()}
              </>
            )}
            <div className="space-y-2">
              <Label htmlFor="edit-payment-method">Payment Method</Label>
              <Select value={editForm.paymentMethod || "none"} onValueChange={(value) => handleEditFormChange('paymentMethod', value === "none" ? "" : value)}>
                <SelectTrigger id="edit-payment-method">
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
            <div className="space-y-2">
              <Label htmlFor="edit-tags">Tags (comma-separated)</Label>
              <Input
                id="edit-tags"
                value={editForm.tags}
                onChange={(e) => handleEditFormChange('tags', e.target.value)}
                placeholder="e.g. work-trip, reimbursable"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-type">Type</Label>
              {}
              <Select value={editForm.type} onValueChange={(value) => handleEditFormChange('type', value)}>
                <SelectTrigger id="edit-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="expense">Expense</SelectItem>
                  <SelectItem value="income">Income</SelectItem>
                  <SelectItem value="refund">Refund</SelectItem>
                  {editingExpense?.type === "transfer" && <SelectItem value="transfer">Transfer</SelectItem>}
                </SelectContent>
              </Select>
            </div>
            {accountState.accounts.length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="edit-account">Account</Label>
                <Select value={editForm.accountId || "none"} onValueChange={(value) => handleEditFormChange('accountId', value === "none" ? "" : value)}>
                  <SelectTrigger id="edit-account">
                    <SelectValue placeholder="No account" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No account</SelectItem>
                    {accountState.accounts.filter((a) => a.isActive).map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="edit-vendor">
                {editForm.type === "income" ? "Received from" : editForm.type === "refund" ? "Refunded by" : editForm.type === "transfer" ? "Name" : "Paid to"}
              </Label>
              <Input
                id="edit-vendor"
                value={editForm.vendor}
                onChange={(e) => handleEditFormChange('vendor', e.target.value)}
                placeholder={editForm.type === "income" ? "Employer, client, or sender" : "Store, business, or person"}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-description">Description</Label>
              <Input
                id="edit-description"
                value={editForm.description}
                onChange={(e) => handleEditFormChange('description', e.target.value)}
                placeholder="Enter description"
              />
            </div>
            {householdState.households.length > 0 && (
              <div className="space-y-2">
                <Label htmlFor="edit-household">Share with</Label>
                <Select
                  value={editForm.householdId || "personal"}
                  onValueChange={(value) => handleEditFormChange("householdId", value === "personal" ? "" : value)}
                >
                  <SelectTrigger id="edit-household">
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
              <Label htmlFor="edit-notes">Notes (Optional)</Label>
              <Textarea
                id="edit-notes"
                value={editForm.notes}
                onChange={(e) => handleEditFormChange('notes', e.target.value)}
                placeholder="Add any additional notes"
                rows={3}
              />
            </div>
          </div>
          <div className="flex justify-end space-x-2">
            <Button variant="outline" onClick={handleCancelEdit} disabled={isSaving}>
              Cancel
            </Button>
            <Button
              onClick={handleSaveEdit}
              disabled={isSaving}
              className="bg-primary hover:bg-primary/90"
            >
              {isSaving ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
