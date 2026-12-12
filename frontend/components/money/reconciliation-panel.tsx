"use client"

import { useState, useCallback } from "react"
import axios from "axios"
import { CheckCircle2, AlertTriangle, History } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { CardContent } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Badge } from "@/components/ui/badge"
import type { Account } from "../../contexts/account-context"
import { API_BASE } from "@/lib/api-base"
import { todayYmd } from "@/lib/dates"

type Suggestion = { id: string; vendor: string; description: string; amount: number; type: string; date: string }
type Reconciliation = {
  id: string
  accountId: string
  statementDate: string
  statementBalance: number
  computedBalance: number
  difference: number
  status: "balanced" | "discrepancy"
  explanation?: string
  createdAt: string
  suggestions?: Suggestion[]
}

function todayDateString() {
  return todayYmd()
}

export function ReconciliationPanel({ account, currencySymbol }: { account: Account; currencySymbol: string }) {
  const base = (API_BASE) + `/api/v1/accounts/${account.id}`

  const [statementDate, setStatementDate] = useState(todayDateString)
  const [statementBalance, setStatementBalance] = useState("")
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<Reconciliation | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [history, setHistory] = useState<Reconciliation[]>([])
  const [showHistory, setShowHistory] = useState(false)
  const [markingId, setMarkingId] = useState<string | null>(null)

  const loadHistory = useCallback(async () => {
    try {
      const res = await axios.get(`${base}/reconciliations`, { withCredentials: true })
      setHistory(res.data.data)
    } catch {
    }
  }, [base])

  const handleToggleHistory = () => {
    const next = !showHistory
    setShowHistory(next)
    if (next) loadHistory()
  }

  const handleRun = async () => {
    setError(null)
    setRunning(true)
    try {
      const res = await axios.post(
        `${base}/reconcile`,
        { statementDate, statementBalance: Number(statementBalance) },
        { withCredentials: true }
      )
      setResult(res.data.data)
      if (showHistory) loadHistory()
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Could not run reconciliation.")
    } finally {
      setRunning(false)
    }
  }

  const handleMarkReconciled = async (transactionId: string) => {
    setMarkingId(transactionId)
    try {
      await axios.post(`${base}/transactions/${transactionId}/reconcile`, {}, { withCredentials: true })
      setResult((prev) => (prev ? { ...prev, suggestions: (prev.suggestions || []).filter((s) => s.id !== transactionId) } : prev))
    } catch {
    } finally {
      setMarkingId(null)
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Compare {account.name} against a real-world statement. Enter the ending date and balance it shows - we&apos;ll check it against what this app has recorded.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label>Statement date</Label>
          <Input type="date" value={statementDate} onChange={(e) => setStatementDate(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>Statement balance</Label>
          <Input type="number" value={statementBalance} onChange={(e) => setStatementBalance(e.target.value)} placeholder="0" />
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <Button onClick={handleRun} disabled={running || !statementDate || statementBalance === ""}>
        {running ? "Checking..." : "Reconcile"}
      </Button>

      {result && (
        <GlassCard>
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {result.status === "balanced" ? (
                  <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-orange-500 shrink-0" />
                )}
                <span className="font-medium">{result.status === "balanced" ? "Balanced" : "Discrepancy found"}</span>
              </div>
              {result.status === "discrepancy" && (
                <Badge variant="destructive">
                  {currencySymbol}
                  {Math.abs(result.difference).toLocaleString()} {result.difference > 0 ? "missing from the app" : "extra in the app"}
                </Badge>
              )}
            </div>
            <div className="text-sm text-muted-foreground grid grid-cols-1 sm:grid-cols-2 gap-1">
              <span>
                App balance as of {result.statementDate}: {currencySymbol}
                {result.computedBalance.toLocaleString()}
              </span>
              <span>
                Statement balance: {currencySymbol}
                {result.statementBalance.toLocaleString()}
              </span>
            </div>
            {result.explanation && <p className="text-sm whitespace-pre-line bg-muted rounded-md p-3">{result.explanation}</p>}
            {result.suggestions && result.suggestions.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium">Possible cause - amount matches the gap exactly:</p>
                {result.suggestions.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 text-sm border rounded-md p-2">
                    <span className="truncate">
                      {s.vendor} - {currencySymbol}
                      {s.amount.toLocaleString()} ({new Date(s.date).toLocaleDateString()})
                    </span>
                    <Button size="sm" variant="outline" onClick={() => handleMarkReconciled(s.id)} disabled={markingId === s.id}>
                      Mark reconciled
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </GlassCard>
      )}

      <Button variant="ghost" size="sm" onClick={handleToggleHistory}>
        <History className="w-4 h-4 mr-2" />
        {showHistory ? "Hide history" : "View history"}
      </Button>
      {showHistory && (
        <div className="space-y-2">
          {history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No past reconciliations yet.</p>
          ) : (
            history.map((h) => (
              <div key={h.id} className="flex items-center justify-between gap-2 text-sm border rounded-md p-2">
                <span>{h.statementDate}</span>
                <span>
                  {currencySymbol}
                  {h.statementBalance.toLocaleString()}
                </span>
                <Badge variant={h.status === "balanced" ? "outline" : "destructive"}>{h.status}</Badge>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
