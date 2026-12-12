"use client"

import AuthGuard from "../../components/auth-guard"
import Settings from "../../settings"

export default function SettingsPage() {
  return (
    <AuthGuard>
      <Settings />
    </AuthGuard>
  )
}
