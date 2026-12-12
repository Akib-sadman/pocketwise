"use client"

import AuthGuard from "../../components/auth-guard"
import Planning from "../../planning"

export default function PlanningPage() {
  return (
    <AuthGuard>
      <Planning />
    </AuthGuard>
  )
}
