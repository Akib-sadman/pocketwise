"use client"

import { useCallback, useState } from "react"
import { useDropzone, type FileRejection } from "react-dropzone"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Upload, FileImage, CheckCircle, AlertTriangle, Loader2, Store, Receipt as ReceiptIcon, Trash2, Plus } from "lucide-react"
import { useExpense } from "./contexts/expense-context"
import { AppShell } from "./components/app-shell"
import ReceiptHistory from "./receipt-history"
import { CATEGORIES, PAYMENT_METHODS } from "./lib/categories"
import { uploadReceipt, getReceipt, confirmReceipt, type Receipt, type ReceiptLineItem } from "./lib/receipts-api"
import { confidenceBadge, fieldRingClass, LOW_CONFIDENCE_THRESHOLD } from "./lib/receipt-confidence"
import { ymdToUtcNoon } from "./lib/dates"

interface EditableItem {
  name: string
  price: string
  confidence: number
}

export default function ReceiptReview() {
  const { dispatch } = useExpense()

  const [view, setView] = useState<"scan" | "history">("scan")
  const [isLoadingExisting, setIsLoadingExisting] = useState(false)

  const [isUploading, setIsUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [duplicateOf, setDuplicateOf] = useState<Receipt | null>(null)
  const [pendingFile, setPendingFile] = useState<File | null>(null)

  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [possibleDuplicates, setPossibleDuplicates] = useState<Receipt[]>([])
  const [dismissedFuzzyWarning, setDismissedFuzzyWarning] = useState(false)

  const [vendor, setVendor] = useState("")
  const [date, setDate] = useState("") 
  const [total, setTotal] = useState("")
  const [category, setCategory] = useState("")
  const [paymentMethod, setPaymentMethod] = useState<string>("")
  const [notes, setNotes] = useState("")
  const [items, setItems] = useState<EditableItem[]>([])

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  function applyReceiptToForm(r: Receipt) {
    setVendor(r.merchant || "")
    setDate(r.receiptDate || "")
    setTotal(r.totalCents !== null ? (r.totalCents / 100).toFixed(2) : "")
    setCategory(CATEGORIES.some((c) => c.value === r.suggestedCategory) ? (r.suggestedCategory as string) : "")
    setPaymentMethod(r.paymentMethod || "")
    setItems(
      r.lineItems.map((item: ReceiptLineItem) => ({
        name: item.name,
        price: (item.unitPriceCents / 100).toFixed(2),
        confidence: item.confidence,
      }))
    )
  }

  async function runUpload(file: File, force = false) {
    setIsUploading(true)
    setUploadError(null)
    if (!force) setDuplicateOf(null)

    const result = await uploadReceipt(file, { force })
    setIsUploading(false)

    if (!result.success) {
      if (result.error === "duplicate_image") {
        setDuplicateOf({} as Receipt)
        setPendingFile(file)
        return
      }
      setUploadError(result.error)
      return
    }

    setDuplicateOf(null)
    setPendingFile(null)
    setReceipt(result.data.receipt)
    setImageUrl(result.data.imageUrl)
    setPossibleDuplicates(result.data.possibleDuplicates)
    setDismissedFuzzyWarning(false)
    applyReceiptToForm(result.data.receipt)
  }

  async function loadExistingReceipt(id: string) {
    setView("scan")
    setSubmitted(false)
    setSubmitError(null)
    setDuplicateOf(null)
    setPendingFile(null)
    setIsLoadingExisting(true)
    setUploadError(null)
    const result = await getReceipt(id)
    setIsLoadingExisting(false)
    if (!result.success) {
      setUploadError(result.error)
      return
    }
    setReceipt(result.data.receipt)
    setImageUrl(result.data.imageUrl)
    setPossibleDuplicates([])
    setDismissedFuzzyWarning(true)
    applyReceiptToForm(result.data.receipt)
  }

  const onDrop = useCallback((acceptedFiles: File[], fileRejections: FileRejection[]) => {
    if (fileRejections.length > 0) {
      const code = fileRejections[0].errors[0]?.code
      setUploadError(
        code === "file-too-large"
          ? "Image must be 1MB or smaller."
          : code === "file-invalid-type"
            ? "File must be a JPEG, PNG, or WebP image."
            : "That file couldn't be used."
      )
      return
    }
    const file = acceptedFiles[0]
    if (file) runUpload(file)
  }, [])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"] },
    maxFiles: 1,
    maxSize: 1024 * 1024, 
    disabled: isUploading || isLoadingExisting,
  })

  function resetAll() {
    setReceipt(null)
    setImageUrl(null)
    setPossibleDuplicates([])
    setDuplicateOf(null)
    setPendingFile(null)
    setVendor("")
    setDate("")
    setTotal("")
    setCategory("")
    setPaymentMethod("")
    setNotes("")
    setItems([])
    setUploadError(null)
    setSubmitError(null)
    setSubmitted(false)
  }

  function updateItem(index: number, field: "name" | "price", value: string) {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)))
  }

  function removeItem(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!receipt) return
    setSubmitError(null)

    if (!vendor.trim() || !category || !total) {
      setSubmitError("Vendor, category, and total are required.")
      return
    }
    const amount = Number.parseFloat(total)
    if (!Number.isFinite(amount) || amount <= 0) {
      setSubmitError("Total must be a positive number.")
      return
    }

    setIsSubmitting(true)
    const result = await confirmReceipt(receipt.id, {
      vendor: vendor.trim(),
      category,
      amount,
      date: date ? ymdToUtcNoon(date).toISOString() : undefined,
      paymentMethod: paymentMethod || undefined,
      notes: notes || undefined,
      description: vendor.trim(),
      items: items
        .filter((item) => item.name.trim())
        .map((item) => ({ name: item.name.trim(), price: Number.parseFloat(item.price) || undefined })),
    })
    setIsSubmitting(false)

    if (!result.success) {
      setSubmitError(result.error)
      return
    }

    dispatch({ type: "ADD_EXPENSE", payload: result.data })
    setSubmitted(true)
  }

  return (
    <AppShell>
      <div className="container mx-auto p-6 max-w-4xl">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-foreground">Receipt Review</h1>
          <p className="hidden sm:block text-muted-foreground">Scan a receipt, review the extracted details, and save it as an expense.</p>
        </div>

        <div className="flex gap-2 mb-6">
          <Button variant={view === "scan" ? "default" : "outline"} size="sm" onClick={() => setView("scan")}>
            <Upload className="w-4 h-4 mr-2" /> Scan
          </Button>
          <Button variant={view === "history" ? "default" : "outline"} size="sm" onClick={() => setView("history")}>
            <ReceiptIcon className="w-4 h-4 mr-2" /> History
          </Button>
        </div>

        {view === "history" ? (
          <Card>
            <CardContent className="pt-6">
              <ReceiptHistory onContinueReview={loadExistingReceipt} />
            </CardContent>
          </Card>
        ) : submitted ? (
          <Card>
            <CardContent className="py-10 text-center space-y-4">
              <CheckCircle className="w-12 h-12 mx-auto text-green-500" />
              <p className="text-lg font-medium">Expense saved</p>
              <Button onClick={resetAll}>Scan another receipt</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Upload className="w-5 h-5" />
                  Upload Receipt
                </CardTitle>
              </CardHeader>
              <CardContent>
                {!receipt && (
                  <div
                    {...getRootProps()}
                    className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
                      isDragActive ? "border-blue-500 bg-blue-500/10" : "border-border hover:border-gray-400"
                    }`}
                  >
                    <input {...getInputProps()} />
                    <div className="space-y-4">
                      <Upload className="w-12 h-12 mx-auto text-muted-foreground" />
                      <div>
                        <p className="text-lg font-medium">Drop a receipt photo here</p>
                        <p className="text-sm text-muted-foreground">or click to browse (JPEG, PNG, WebP, up to 1MB)</p>
                      </div>
                    </div>
                  </div>
                )}

                {(isUploading || isLoadingExisting) && (
                  <div className="mt-4 flex items-center gap-2 text-sm">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {isUploading ? "Scanning receipt..." : "Loading receipt..."}
                  </div>
                )}

                {duplicateOf && (
                  <Alert className="mt-4 border-amber-500/30 bg-amber-500/10">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    <AlertDescription className="text-amber-700 dark:text-amber-300">
                      You already uploaded this exact photo.
                      <div className="mt-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isUploading}
                          onClick={() => pendingFile && runUpload(pendingFile, true)}
                        >
                          Upload anyway
                        </Button>
                      </div>
                    </AlertDescription>
                  </Alert>
                )}

                {uploadError && (
                  <Alert className="mt-4 border-red-500/30 bg-red-500/10">
                    <AlertTriangle className="h-4 w-4 text-red-600" />
                    <AlertDescription className="text-red-700 dark:text-red-300">{uploadError}</AlertDescription>
                  </Alert>
                )}

                {receipt && imageUrl && (
                  <div className="space-y-3">
                    <img src={imageUrl} alt="Uploaded receipt" className="w-full rounded-lg border max-h-96 object-contain bg-muted" />
                    <Button type="button" variant="outline" size="sm" onClick={resetAll}>
                      <FileImage className="w-4 h-4 mr-2" />
                      Scan a different receipt
                    </Button>
                  </div>
                )}

                {receipt && possibleDuplicates.length > 0 && !dismissedFuzzyWarning && (
                  <Alert className="mt-4 border-amber-500/30 bg-amber-500/10">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    <AlertDescription className="text-amber-700 dark:text-amber-300">
                      Possible duplicate: a receipt from {possibleDuplicates[0].receiptDate} - {possibleDuplicates[0].merchant} - looks similar.
                      <div className="mt-2">
                        <Button type="button" size="sm" variant="outline" onClick={() => setDismissedFuzzyWarning(true)}>
                          Dismiss
                        </Button>
                      </div>
                    </AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>

            <Card className={receipt ? "" : "opacity-50 pointer-events-none"}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ReceiptIcon className="w-5 h-5" />
                  Review &amp; Confirm
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <Label htmlFor="vendor" className="flex items-center gap-1">
                        <Store className="w-3.5 h-3.5" /> Vendor *
                      </Label>
                      {receipt && confidenceBadge(receipt.fieldConfidence.merchant)}
                    </div>
                    <Input
                      id="vendor"
                      value={vendor}
                      onChange={(e) => setVendor(e.target.value)}
                      placeholder="Store or business name"
                      className={fieldRingClass(receipt?.fieldConfidence.merchant)}
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <Label htmlFor="date">Date</Label>
                        {receipt && confidenceBadge(receipt.fieldConfidence.receiptDate)}
                      </div>
                      <Input
                        id="date"
                        type="date"
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        className={fieldRingClass(receipt?.fieldConfidence.receiptDate)}
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <Label htmlFor="total">Total *</Label>
                        {receipt && confidenceBadge(receipt.fieldConfidence.total)}
                      </div>
                      <Input
                        id="total"
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={total}
                        onChange={(e) => setTotal(e.target.value)}
                        placeholder="0.00"
                        className={fieldRingClass(receipt?.fieldConfidence.total)}
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="category">Category *</Label>
                      <Select value={category} onValueChange={setCategory}>
                        <SelectTrigger id="category">
                          <SelectValue placeholder="Select category" />
                        </SelectTrigger>
                        <SelectContent>
                          {CATEGORIES.map((c) => (
                            <SelectItem key={c.value} value={c.value}>
                              {c.icon} {c.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <Label htmlFor="paymentMethod">Payment method</Label>
                        {receipt && confidenceBadge(receipt.fieldConfidence.paymentMethod)}
                      </div>
                      <Select value={paymentMethod || "none"} onValueChange={(v) => setPaymentMethod(v === "none" ? "" : v)}>
                        <SelectTrigger id="paymentMethod" className={fieldRingClass(receipt?.fieldConfidence.paymentMethod)}>
                          <SelectValue placeholder="Not specified" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Not specified</SelectItem>
                          {PAYMENT_METHODS.map((p) => (
                            <SelectItem key={p.value} value={p.value}>
                              {p.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {items.length > 0 && (
                    <div>
                      <Label>Line items</Label>
                      <div className="space-y-2 mt-1">
                        {items.map((item, index) => (
                          <div key={index} className="flex items-center gap-2">
                            <Input
                              value={item.name}
                              onChange={(e) => updateItem(index, "name", e.target.value)}
                              placeholder="Item name"
                              className={`flex-1 ${item.confidence < LOW_CONFIDENCE_THRESHOLD ? "ring-1 ring-amber-300" : ""}`}
                            />
                            <Input
                              value={item.price}
                              onChange={(e) => updateItem(index, "price", e.target.value)}
                              type="number"
                              step="0.01"
                              placeholder="0.00"
                              className={`w-24 ${item.confidence < LOW_CONFIDENCE_THRESHOLD ? "ring-1 ring-amber-300" : ""}`}
                            />
                            {confidenceBadge(item.confidence)}
                            <Button type="button" variant="ghost" size="icon" onClick={() => removeItem(index)} title="Remove item" aria-label="Remove item">
                              <Trash2 className="w-4 h-4 text-muted-foreground" />
                            </Button>
                          </div>
                        ))}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-2"
                        onClick={() => setItems((prev) => [...prev, { name: "", price: "", confidence: 1 }])}
                      >
                        <Plus className="w-4 h-4 mr-1" /> Add item
                      </Button>
                    </div>
                  )}

                  <div>
                    <Label htmlFor="notes">Notes</Label>
                    <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
                  </div>

                  {submitError && (
                    <Alert className="border-red-500/30 bg-red-500/10">
                      <AlertTriangle className="h-4 w-4 text-red-600" />
                      <AlertDescription className="text-red-700 dark:text-red-300">{submitError}</AlertDescription>
                    </Alert>
                  )}

                  <Button type="submit" className="w-full" disabled={!receipt || isSubmitting}>
                    {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle className="w-4 h-4 mr-2" />}
                    Save as expense
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  )
}
