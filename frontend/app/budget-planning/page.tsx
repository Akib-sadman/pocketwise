"use client"

import AuthGuard from "../../components/auth-guard"
import { RedirectToPlanning } from "../../components/planning/redirect-to-planning"

export default function BudgetPlanningPage() {
  return (
    <AuthGuard>
      <RedirectToPlanning tab="budgets" />
    </AuthGuard>
  )
}
