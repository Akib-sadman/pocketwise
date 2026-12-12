"use client"

import { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import axios from "axios"
import { Wallet, AlertTriangle } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { getCurrencySymbol, formatMoney } from "@/lib/currency"

interface ShareView {
  groupName: string
  currency: string
  memberName: string
  netBalance: number
  settlementPlan: { counterpartyName: string; amount: number; youOwe: boolean }[]
  expenses: { id: string; description: string; expenseDate: string; paidByName: string; yourShare: number; totalAmount: number }[]
}

export function SplitlyShareViewClient() {
  const params = useParams<{ token: string }>()
  const [view, setView] = useState<ShareView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    axios
      .get(`/api/v1/public/splitly/${params.token}`)
      .then((res) => setView(res.data.data))
      .catch((err) => setError(err?.response?.data?.error?.message || "This link is invalid, expired, or has been revoked."))
      .finally(() => setLoading(false))
  }, [params.token])

  const header = (
    <div className="flex items-center gap-2 mb-8">
      <div className="w-9 h-9 bg-primary rounded-xl flex items-center justify-center shrink-0">
        <Wallet className="w-5 h-5 text-white" />
      </div>
      <span className="font-semibold text-foreground">Pocketwise</span>
    </div>
  )

  if (loading) {
    return (
      <main className="min-h-screen bg-background p-4 lg:p-8">
        <div className="max-w-lg mx-auto">
          {header}
          <p className="text-muted-foreground text-center py-10">Loading...</p>
        </div>
      </main>
    )
  }

  if (error || !view) {
    return (
      <main className="min-h-screen bg-background p-4 lg:p-8">
        <div className="max-w-lg mx-auto">
          {header}
          <Card>
            <CardContent className="py-10 text-center space-y-3">
              <AlertTriangle className="w-8 h-8 text-destructive mx-auto" />
              <p className="text-muted-foreground">{error}</p>
            </CardContent>
          </Card>
        </div>
      </main>
    )
  }

  const symbol = getCurrencySymbol(view.currency)
  const isOwed = view.netBalance > 0

  return (
    <main className="min-h-screen bg-background p-4 lg:p-8">
      <div className="max-w-lg mx-auto space-y-6">
        {header}

        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-foreground">{view.groupName}</h1>
          <p className="text-sm text-muted-foreground">{view.memberName}&apos;s balance - view only, no account needed</p>
        </div>

        <Card>
          <CardContent className="p-6 text-center space-y-1">
            <p className="text-sm text-muted-foreground">{isOwed ? "You are owed" : view.netBalance < 0 ? "You owe" : "Settled up"}</p>
            <p className={`text-3xl font-bold ${isOwed ? "text-success" : view.netBalance < 0 ? "text-danger" : "text-foreground"}`}>
              {formatMoney(Math.abs(view.netBalance), symbol, { exact: true })}
            </p>
          </CardContent>
        </Card>

        {view.settlementPlan.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-muted-foreground">Who to settle with</h2>
            {view.settlementPlan.map((line, i) => (
              <Card key={i}>
                <CardContent className="p-4 text-sm">
                  {line.youOwe
                    ? `You owe ${line.counterpartyName} ${formatMoney(line.amount, symbol, { exact: true })}`
                    : `${line.counterpartyName} owes you ${formatMoney(line.amount, symbol, { exact: true })}`}
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {view.expenses.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-muted-foreground">Your expenses in this group</h2>
            {view.expenses.map((e) => (
              <Card key={e.id}>
                <CardContent className="p-4 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium">{e.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {e.expenseDate} - paid by {e.paidByName}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium">
                      {formatMoney(e.yourShare, symbol, { exact: true })}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      of {formatMoney(e.totalAmount, symbol, { exact: true })}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
