"use client"

import AuthGuard from "../../components/auth-guard"
import Ai from "../../ai"

export default function AiPage() {
  return (
    <AuthGuard>
      <Ai />
    </AuthGuard>
  )
}
