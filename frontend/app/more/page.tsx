"use client"

import AuthGuard from "../../components/auth-guard"
import More from "../../more"

export default function MorePage() {
  return (
    <AuthGuard>
      <More />
    </AuthGuard>
  )
}
