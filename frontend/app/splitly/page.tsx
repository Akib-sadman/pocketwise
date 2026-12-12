"use client"

import AuthGuard from "../../components/auth-guard"
import Splitly from "../../splitly"

export default function SplitlyPage() {
  return (
    <AuthGuard>
      <Splitly />
    </AuthGuard>
  )
}
