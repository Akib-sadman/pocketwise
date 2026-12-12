"use client"

import AuthGuard from "../../components/auth-guard"
import { RedirectToInsights } from "../../components/insights/redirect-to-insights"

export default function ExpenseHistoryPage() {
  return (
    <AuthGuard>
      <RedirectToInsights tab="transactions" />
    </AuthGuard>
  )
}
