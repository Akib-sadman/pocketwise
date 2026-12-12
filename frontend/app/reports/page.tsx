"use client"

import AuthGuard from "../../components/auth-guard"
import { RedirectToInsights } from "@/components/insights/redirect-to-insights"

export default function ReportsPage() {
  return (
    <AuthGuard>
      <RedirectToInsights tab="reports" />
    </AuthGuard>
  )
}
