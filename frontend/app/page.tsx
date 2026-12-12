"use client"

import AuthGuard from "../components/auth-guard"
import PocketwiseDashboard from "../dashboard"

export default function Page() {
  return (
    <AuthGuard>
      <PocketwiseDashboard />
    </AuthGuard>
  )
}
