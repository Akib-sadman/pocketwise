"use client"

import AuthGuard from "../../components/auth-guard"
import FamilyDashboard from "../../family-dashboard"

export default function FamilyDashboardPage() {
  return (
    <AuthGuard>
      <FamilyDashboard />
    </AuthGuard>
  )
}
