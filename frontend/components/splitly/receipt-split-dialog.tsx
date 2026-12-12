"use client"

import { useRef, useState } from "react"
import { Upload, Loader2, Receipt as ReceiptIcon, Trash2, X, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { uploadReceipt, deleteReceipt, type Receipt } from "@/lib/receipts-api"
import { confidenceBadge, fieldRingClass } from "@/lib/receipt-confidence"
import { useGroups, type Group, type GroupMember } from "@/contexts/groups-context"
import { todayYmd } from "@/lib/dates"

interface DraftItem {
  key: string
  name: string
  amount: string
  confidence: number
  memberIds: string[]
}

export function ReceiptSplitDialog({
  group,
  open,
  onOpenChange,
  onCreated,
}: {
  group: Group
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: () => void
}) {
  const { addExpense } = useGroups()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const activeMembers = group.members.filter((m: GroupMember) => m.isActive)

  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<Receipt | null>(null)

  const [vendor, setVendor] = useState("")
  const [date, setDate] = useState("")
  const [paidBy, setPaidBy] = useState(activeMembers[0]?.id ?? "")
  const [items, setItems] = useState<DraftItem[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [duplicateFile, setDuplicateFile] = useState<File | null>(null)

  const reset = () => {
    setUploadError(null)
    setReceipt(null)
    setVendor("")
    setDate("")
    setPaidBy(activeMembers[0]?.id ?? "")
    setItems([])
    setSubmitError(null)
    setDuplicateFile(null)
  }

  const handleClose = (next: boolean) => {
    if (!next) reset()
    onOpenChange(next)
  }

  const handleFileSelect = async (file: File, force = false) => {
    if (!force) {
      if (file.size > 1024 * 1024) return setUploadError("Image must be 1MB or smaller.")
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return setUploadError("File must be a JPEG, PNG, or WebP image.")
    }

    setUploading(true)
    setUploadError(null)
    const result = await uploadReceipt(file, { force })
    setUploading(false)
    if (!result.success) {
      if (result.error === "duplicate_image") {
        setDuplicateFile(file)
        return setUploadError("You've already uploaded this receipt.")
      }
      return setUploadError(result.error)
    }
    setDuplicateFile(null)

    const r = result.data.receipt
    setReceipt(r)
    setVendor(r.merchant || "")
    setDate(r.receiptDate || todayYmd())
    setItems(
      r.lineItems.map((item, i) => ({
        key: `${i}-${item.name}`,
        name: item.name,
        amount: (item.unitPriceCents / 100).toFixed(2),
        confidence: item.confidence,
        memberIds: activeMembers.map((m) => m.id),
      }))
    )
  }

  const updateItem = (key: string, patch: Partial<DraftItem>) => {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)))
  }

  const removeItem = (key: string) => {
    setItems((prev) => prev.filter((it) => it.key !== key))
  }

  const toggleItemMember = (key: string, memberId: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.key === key ? { ...it, memberIds: it.memberIds.includes(memberId) ? it.memberIds.filter((id) => id !== memberId) : [...it.memberIds, memberId] } : it
      )
    )
  }

  const total = items.reduce((sum, it) => sum + (Number.parseFloat(it.amount) || 0), 0)

  const perMember = activeMembers.map((m) => {
    const owed = items.reduce((sum, it) => {
      if (!it.memberIds.includes(m.id)) return sum
      const amount = Number.parseFloat(it.amount) || 0
      return sum + amount / it.memberIds.length
    }, 0)
    return { member: m, owed }
  })

  const handleConfirm = async () => {
    if (!vendor.trim()) return setSubmitError("Vendor/description is required.")
    if (!paidBy) return setSubmitError("Choose who paid.")
    if (items.length === 0) return setSubmitError("Add at least one item.")
    if (items.some((it) => !it.name.trim() || !(Number.parseFloat(it.amount) > 0))) return setSubmitError("Every item needs a name and a positive amount.")
    if (items.some((it) => it.memberIds.length === 0)) return setSubmitError("Every item needs at least one member assigned.")

    setSubmitting(true)
    setSubmitError(null)
    const result = await addExpense(group.id, {
      description: vendor.trim(),
      amount: Math.round(total * 100) / 100,
      paidBy,
      expenseDate: date || undefined,
      splitType: "item",
      items: items.map((it) => ({ name: it.name.trim(), amount: Number.parseFloat(it.amount), memberIds: it.memberIds })),
    })
    setSubmitting(false)
    if (!result.success) return setSubmitError(result.error || "Could not save this split.")

    if (receipt) await deleteReceipt(receipt.id)

    handleClose(false)
    onCreated()
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ReceiptIcon className="w-5 h-5" /> Scan Receipt - {group.name}
          </DialogTitle>
        </DialogHeader>

        {!receipt ? (
          <div className="space-y-4 py-4">
            {uploadError && (
              <Alert className="border-red-500/30 bg-red-500/10">
                <AlertDescription className="text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
                  <span>{uploadError}</span>
                  {duplicateFile && (
                    <Button size="sm" variant="outline" onClick={() => handleFileSelect(duplicateFile, true)}>
                      Upload anyway
                    </Button>
                  )}
                </AlertDescription>
              </Alert>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) handleFileSelect(file)
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="w-full border-2 border-dashed rounded-lg py-12 flex flex-col items-center gap-2 text-muted-foreground hover:border-primary hover:text-primary transition-colors"
            >
              {uploading ? <Loader2 className="w-8 h-8 animate-spin" /> : <Upload className="w-8 h-8" />}
              <span className="text-sm">{uploading ? "Scanning receipt..." : "Tap to choose a receipt photo"}</span>
              <span className="text-xs">JPEG, PNG, or WebP - 1MB max</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4 py-2">
            {submitError && (
              <Alert className="border-red-500/30 bg-red-500/10">
                <AlertDescription className="text-red-700 dark:text-red-300">{submitError}</AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1.5">
                  Vendor {confidenceBadge(receipt.fieldConfidence.merchant)}
                </Label>
                <Input value={vendor} onChange={(e) => setVendor(e.target.value)} className={fieldRingClass(receipt.fieldConfidence.merchant)} />
              </div>
              <div className="space-y-1.5">
                <Label className="flex items-center gap-1.5">
                  Date {confidenceBadge(receipt.fieldConfidence.receiptDate)}
                </Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={fieldRingClass(receipt.fieldConfidence.receiptDate)} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Paid by</Label>
              <div className="flex flex-wrap gap-2">
                {activeMembers.map((m) => (
                  <Button key={m.id} size="sm" variant={paidBy === m.id ? "default" : "outline"} onClick={() => setPaidBy(m.id)} aria-pressed={paidBy === m.id}>
                    {m.displayName}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Items - assign who shares each one</Label>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {items.map((item) => (
                  <div key={item.key} className={`p-3 rounded-lg bg-muted space-y-2 ${fieldRingClass(item.confidence)}`}>
                    <div className="flex items-center gap-2">
                      <Input value={item.name} onChange={(e) => updateItem(item.key, { name: e.target.value })} placeholder="Item name" className="flex-1 h-8" />
                      <Input
                        type="number"
                        step="0.01"
                        value={item.amount}
                        onChange={(e) => updateItem(item.key, { amount: e.target.value })}
                        className="w-24 h-8"
                      />
                      {confidenceBadge(item.confidence)}
                      <button onClick={() => removeItem(item.key)} aria-label="Remove item" className="hover:text-red-500">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeMembers.map((m) => {
                        const included = item.memberIds.includes(m.id)
                        return (
                          <button
                            key={m.id}
                            onClick={() => toggleItemMember(item.key, m.id)}
                            aria-pressed={included}
                            className={`text-xs px-2 py-1 border ${included ? "bg-primary/10 border-primary/30 text-primary" : "border-muted-foreground/30 text-muted-foreground"}`}
                          >
                            {m.displayName}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
                {items.length === 0 && <p className="text-sm text-muted-foreground">No items detected - add one below.</p>}
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    { key: `${Date.now()}-${Math.random()}`, name: "", amount: "", confidence: 1, memberIds: activeMembers.map((m) => m.id) },
                  ])
                }
              >
                <Plus className="w-3.5 h-3.5 mr-1.5" /> Add item
              </Button>
            </div>

            <div className="space-y-1.5 border-t pt-3">
              <Label>Each member&apos;s share</Label>
              {perMember.map(({ member, owed }) => (
                <div key={member.id} className="flex items-center justify-between text-sm">
                  <span>{member.displayName}</span>
                  <span className="font-medium">
                    {group.currency} {owed.toFixed(2)}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between text-sm font-semibold pt-1 border-t">
                <span>Total</span>
                <span>
                  {group.currency} {total.toFixed(2)}
                </span>
              </div>
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  reset()
                }}
              >
                <X className="w-3.5 h-3.5 mr-1.5" /> Rescan
              </Button>
              <Button onClick={handleConfirm} disabled={submitting}>
                {submitting ? "Saving..." : "Confirm split"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
