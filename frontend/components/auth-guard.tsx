"use client"

import type React from "react"

import { useEffect } from "react"
import { usePathname, useRouter } from "next/navigation"
import { Wallet, Sun, Moon } from "lucide-react"
import { useAuth } from "../contexts/auth-context"
import { useTheme } from "../contexts/theme-context"
import AuthPage from "./auth-page"
import { NEU_BG, NEU_RAISED_SM, NEU_RAISED_ACCENT, NEU_TEXT_HEADING, NEU_TEXT_MUTED, NEU_TEXT_HEADING_HOVER } from "@/lib/neumorphic-auth-theme"

interface AuthGuardProps {
  children: React.ReactNode
}

export default function AuthGuard({ children }: AuthGuardProps) {
  const { state } = useAuth()
  const { resolvedTheme, setTheme } = useTheme()
  const pathname = usePathname()
  const router = useRouter()

  const needsOnboarding = state.isAuthenticated && !state.user?.onboarding?.completedAt && pathname !== "/onboarding"

  useEffect(() => {
    if (needsOnboarding) router.replace("/onboarding")
  }, [needsOnboarding, router])

  if (state.isLoading || needsOnboarding) {
    return (
      <main className={`min-h-screen ${NEU_BG} flex items-center justify-center p-4`}>
        {}
        <button
          type="button"
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          aria-label={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          className={`fixed top-6 right-6 w-11 h-11 rounded-full ${NEU_BG} ${NEU_RAISED_SM} flex items-center justify-center ${NEU_TEXT_MUTED} ${NEU_TEXT_HEADING_HOVER} active:shadow-[inset_3px_3px_6px_rgba(163,177,198,0.5),inset_-3px_-3px_6px_rgba(255,255,255,0.7)]`}
        >
          {resolvedTheme === "dark" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>

        <div className="text-center space-y-4">
          <div
            className={`w-16 h-16 rounded-round bg-primary text-primary-foreground ${NEU_RAISED_ACCENT} flex items-center justify-center mx-auto`}
          >
            <Wallet className="w-7 h-7 text-white" />
          </div>
          <h1 className={`text-2xl font-bold ${NEU_TEXT_HEADING}`}>Welcome back</h1>
        </div>
      </main>
    )
  }
  if (!state.isAuthenticated) {
    return <AuthPage />
  }
  return <>{children}</>
}
