"use client"

import AuthGuard from "../../components/auth-guard"
import Insights from "../../insights"

export default function InsightsPage() {
  return (
    <AuthGuard>
      <Insights />
    </AuthGuard>
  )
}
