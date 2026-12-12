"use client"

import { Suspense } from "react"
import { useSearchParams } from "next/navigation"
import AuthGuard from "../../components/auth-guard"
import { RedirectToInsights } from "../../components/insights/redirect-to-insights"

// Transactions and accounts now live under Insights; keep old /money links working.
function MoneyRedirect() {
  const tab = useSearchParams().get("tab")
  return <RedirectToInsights tab={tab === "accounts" || tab === "overview" ? tab : "transactions"} />
}

export default function MoneyPage() {
  return (
    <AuthGuard>
      <Suspense fallback={null}>
        <MoneyRedirect />
      </Suspense>
    </AuthGuard>
  )
}
