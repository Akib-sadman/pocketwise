"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Loader2, Search, ExternalLink, Trash2, ArrowRight } from "lucide-react"
import { listReceipts, getReceipt, deleteReceipt, type Receipt } from "./lib/receipts-api"

const STATUS_LABEL: Record<Receipt["status"], string> = {
  pending: "Needs review",
  converted: "Saved",
  dismissed: "Dismissed",
}

const STATUS_BADGE_CLASS: Record<Receipt["status"], string> = {
  pending: "border-amber-500/30 text-amber-700 dark:text-amber-300 bg-amber-500/10",
  converted: "border-green-500/30 text-green-700 dark:text-green-300 bg-green-500/10",
  dismissed: "border-border text-muted-foreground bg-muted",
}

export default function ReceiptHistory({ onContinueReview }: { onContinueReview: (receiptId: string) => void }) {
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState<string>("all")
  const [busyId, setBusyId] = useState<string | null>(null)

  const requestIdRef = useRef(0)

  const runSearch = useCallback(async () => {
    const requestId = ++requestIdRef.current
    setIsLoading(true)
    setError(null)
    const result = await listReceipts({
      search: search.trim() || undefined,
      status: status === "all" ? undefined : (status as Receipt["status"]),
      limit: 50,
    })
    if (requestId !== requestIdRef.current) return 
    setIsLoading(false)
    if (!result.success) {
      setReceipts([])
      setError(result.error)
      return
    }
    setReceipts(result.data)
  }, [search, status])

  useEffect(() => {
    const timer = setTimeout(runSearch, 300)
    return () => clearTimeout(timer)
  }, [runSearch])

  async function handleView(id: string) {
    setBusyId(id)
    const result = await getReceipt(id)
    setBusyId(null)
    if (!result.success) {
      setError(result.error)
      return
    }
    const opened = window.open(result.data.imageUrl, "_blank", "noopener,noreferrer")
    if (!opened) setError("Your browser blocked the receipt image from opening in a new tab.")
  }

  async function handleDelete(id: string) {
    setBusyId(id)
    const result = await deleteReceipt(id)
    setBusyId(null)
    if (!result.success) {
      setError(result.error)
      return
    }
    await runSearch()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by merchant" className="pl-9" />
        </div>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="sm:w-48" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="pending">Needs review</SelectItem>
            <SelectItem value="converted">Saved</SelectItem>
            <SelectItem value="dismissed">Dismissed</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading receipts...
        </div>
      ) : receipts.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">No receipts match these filters.</p>
      ) : (
        <div className="space-y-2">
          {receipts.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-3 border rounded-lg p-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium truncate">{r.merchant || "Unknown merchant"}</span>
                  <Badge variant="outline" className={`text-xs ${STATUS_BADGE_CLASS[r.status]}`}>
                    {STATUS_LABEL[r.status]}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {r.receiptDate || "No date"} {r.totalCents !== null && `- ${r.currency} ${(r.totalCents / 100).toFixed(2)}`}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {r.status === "pending" && (
                  <Button size="sm" variant="outline" disabled={busyId === r.id} onClick={() => onContinueReview(r.id)}>
                    Continue review <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                )}
                <Button size="icon" variant="ghost" disabled={busyId === r.id} onClick={() => handleView(r.id)} title="View image">
                  <ExternalLink className="w-4 h-4" />
                </Button>
                <Button size="icon" variant="ghost" disabled={busyId === r.id} onClick={() => handleDelete(r.id)} title="Delete">
                  <Trash2 className="w-4 h-4 text-muted-foreground" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
