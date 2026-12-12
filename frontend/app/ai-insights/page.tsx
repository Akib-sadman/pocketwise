"use client"

import AuthGuard from "../../components/auth-guard"
import { RedirectToAi } from "@/components/ai/redirect-to-ai"

export default function AIInsightsPage() {
  return (
    <AuthGuard>
      <RedirectToAi tab="alerts" />
    </AuthGuard>
  )
}
