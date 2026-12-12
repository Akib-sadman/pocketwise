"use client"

import AuthGuard from "../../components/auth-guard"
import { RedirectToInsights } from "@/components/insights/redirect-to-insights"

export default function AnalyticsPage() {
  return (
    <AuthGuard>
      <RedirectToInsights tab="spending" />
    </AuthGuard>
  )
}
