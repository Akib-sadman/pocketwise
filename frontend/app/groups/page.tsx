"use client"

import AuthGuard from "../../components/auth-guard"
import { RedirectTo } from "../../components/redirect-to"

export default function GroupsPage() {
  return (
    <AuthGuard>
      <RedirectTo href="/splitly" />
    </AuthGuard>
  )
}
