"use client"

import AuthGuard from "../../components/auth-guard"
import Onboarding from "../../onboarding"

export default function OnboardingPage() {
  return (
    <AuthGuard>
      <Onboarding />
    </AuthGuard>
  )
}
