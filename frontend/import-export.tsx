"use client"

import { useRef, useState } from "react"
import { ArrowLeftRight, Download, Upload, CheckCircle, AlertCircle, FileSpreadsheet } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { AppShell } from "./components/app-shell"
import { useImportExport, type ExportOptions, type ImportPreview } from "./contexts/import-export-context"

export default function ImportExport() {
  const { exportTransactions, previewImport, commitImport } = useImportExport()

  const [format, setFormat] = useState<ExportOptions["format"]>("csv")
  const [style, setStyle] = useState<ExportOptions["style"]>("simple")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [includeDuplicates, setIncludeDuplicates] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [commitResult, setCommitResult] = useState<{ imported: number } | null>(null)
  const [commitError, setCommitError] = useState<string | null>(null)

  const handleExport = async () => {
    setExporting(true)
    setExportError(null)
    const result = await exportTransactions({ format, style, dateFrom: dateFrom || undefined, dateTo: dateTo || undefined })
    setExporting(false)
    if (!result.success) setExportError(result.error || "Could not export your transactions.")
  }

  const handleFileSelected = async (file: File) => {
    setPreviewing(true)
    setPreviewError(null)
    setPreview(null)
    setCommitResult(null)
    setCommitError(null)
    const result = await previewImport(file)
    setPreviewing(false)
    if (!result.success) return setPreviewError(result.error || "Could not preview this file.")
    setPreview(result.data || null)
  }

  const handleCommit = async () => {
    if (!preview) return
    const rows = preview.validRows.filter((r) => includeDuplicates || !r.isDuplicate).map((r) => r.data)
    if (rows.length === 0) return setCommitError("No rows to import - everything valid was a duplicate.")
    setCommitting(true)
    setCommitError(null)
    const result = await commitImport(rows)
    setCommitting(false)
    if (!result.success) return setCommitError(result.error || "Could not import these transactions.")
    setCommitResult({ imported: result.imported || 0 })
    setPreview(null)
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  return (
    <AppShell>
      <div className="p-4 lg:p-6">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="space-y-2">
            <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
              <div className="w-10 h-10 bg-primary text-primary-foreground rounded-lg flex items-center justify-center">
                <ArrowLeftRight className="w-6 h-6 text-white" />
              </div>
              Import / Export
            </h1>
            <p className="hidden sm:block text-muted-foreground">Download your transactions as a file, or bring in transactions from a CSV/XLSX file.</p>
          </div>

          {}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Download className="w-4 h-4" />
                Export
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="export-format">Format</Label>
                  <Select value={format} onValueChange={(v) => setFormat(v as ExportOptions["format"])}>
                    <SelectTrigger id="export-format">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="csv">CSV</SelectItem>
                      <SelectItem value="xlsx">Excel (XLSX)</SelectItem>
                      <SelectItem value="pdf">PDF</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="export-style">Style</Label>
                  <Select value={style} onValueChange={(v) => setStyle(v as ExportOptions["style"])}>
                    <SelectTrigger id="export-style">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="simple">Simple</SelectItem>
                      <SelectItem value="accountant">Accountant-ready (Debit/Credit)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>From (optional)</Label>
                  <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>To (optional)</Label>
                  <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
                </div>
              </div>
              <Button onClick={handleExport} disabled={exporting}>
                <Download className="w-4 h-4 mr-2" />
                {exporting ? "Preparing..." : "Download"}
              </Button>
              {exportError && (
                <Alert variant="destructive">
                  <AlertDescription>{exportError}</AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>

          {}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Upload className="w-4 h-4" />
                Import
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label>CSV or XLSX file</Label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx"
                  className="block w-full text-sm text-muted-foreground file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:bg-primary file:text-white file:text-sm hover:file:bg-primary/90"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) handleFileSelected(file)
                  }}
                />
              </div>
              {}
              <details className="text-sm text-muted-foreground border rounded-md p-3">
                <summary className="cursor-pointer font-medium text-foreground">Expected column names</summary>
                <p className="mt-2">
                  Column headers are matched case-insensitively against: <code>date</code>, <code>vendor</code>,{" "}
                  <code>category</code>, <code>subcategory</code>, <code>type</code>, <code>account</code>,{" "}
                  <code>paymentmethod</code>, <code>amount</code> (or <code>debit</code>/<code>credit</code>), <code>notes</code>,{" "}
                  <code>tags</code>. Unrecognized headers are ignored, not remapped - rename your file&apos;s columns to match if
                  your export uses different names.
                </p>
              </details>

              {previewing && <p className="text-sm text-muted-foreground">Reading file...</p>}
              {previewError && (
                <Alert variant="destructive">
                  <AlertDescription>{previewError}</AlertDescription>
                </Alert>
              )}

              {preview && preview.validCount === 0 && preview.totalRows > 0 && (
                <Alert variant="destructive">
                  <AlertDescription>
                    None of this file&apos;s columns were recognized. Check the &quot;Expected column names&quot; list above and
                    rename your file&apos;s headers to match, then try again.
                  </AlertDescription>
                </Alert>
              )}

              {preview && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="secondary">{preview.totalRows} rows in file</Badge>
                    <Badge className="bg-green-500/15 text-green-600 dark:text-green-400" variant="secondary">
                      {preview.validCount} valid
                    </Badge>
                    {preview.invalidCount > 0 && (
                      <Badge className="bg-red-500/15 text-red-600 dark:text-red-400" variant="secondary">
                        {preview.invalidCount} invalid
                      </Badge>
                    )}
                    {preview.duplicateCount > 0 && (
                      <Badge className="bg-orange-500/15 text-orange-600 dark:text-orange-400" variant="secondary">
                        {preview.duplicateCount} possible duplicates
                      </Badge>
                    )}
                  </div>

                  {preview.invalidRows.length > 0 && (
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {preview.invalidRows.map((row) => (
                        <div key={row.rowNumber} className="text-xs p-2 rounded bg-muted flex items-start gap-2">
                          <AlertCircle className="w-3.5 h-3.5 text-red-500 mt-0.5 flex-shrink-0" />
                          <span>
                            Row {row.rowNumber}: {row.errors.join("; ")}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {preview.duplicateCount > 0 && (
                    <div className="flex items-center gap-2">
                      <Checkbox id="include-duplicates" checked={includeDuplicates} onCheckedChange={(v) => setIncludeDuplicates(!!v)} />
                      <Label htmlFor="include-duplicates" className="text-sm font-normal">
                        Import possible duplicates anyway
                      </Label>
                    </div>
                  )}

                  <Button onClick={handleCommit} disabled={committing || preview.validCount === 0}>
                    <FileSpreadsheet className="w-4 h-4 mr-2" />
                    {committing ? "Importing..." : `Import ${preview.validRows.filter((r) => includeDuplicates || !r.isDuplicate).length} transaction(s)`}
                  </Button>
                </div>
              )}

              {commitError && (
                <Alert variant="destructive">
                  <AlertDescription>{commitError}</AlertDescription>
                </Alert>
              )}
              {commitResult && (
                <Alert>
                  <CheckCircle className="h-4 w-4" />
                  <AlertDescription>Imported {commitResult.imported} transaction(s) successfully.</AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>
          </div>
        </div>
      </div>
    </AppShell>
  )
}
