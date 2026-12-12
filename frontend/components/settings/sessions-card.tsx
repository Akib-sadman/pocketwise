"use client"

import { useState } from "react"
import { Monitor, AlertTriangle, CheckCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useAuth } from "@/contexts/auth-context"
import { revokeOtherSessions } from "@/lib/sessions-api"

function errorMessage(err: any, fallback: string): string {
  return err?.response?.data?.error?.message || fallback
}









export function SessionsCard() {
  const { state: authState, logout } = useAuth()
  const [busy, setBusy] = useState<"others" | "everywhere" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const handleRevoke = async () => {
    if (!authState.user) return
    setBusy("others")
    setError(null)
    setSuccess(null)
    try {
      await revokeOtherSessions(authState.user.id)
      setSuccess("You've been logged out of every other session. This device stays signed in.")
    } catch (err) {
      setError(errorMessage(err, "Could not log out other sessions."))
    } finally {
      setBusy(null)
    }
  }








  const handleLogoutEverywhere = async () => {
    if (!authState.user) return
    setBusy("everywhere")
    setError(null)
    try {
      await revokeOtherSessions(authState.user.id)
      await logout()
    } catch (err) {
      setError(errorMessage(err, "Could not log out everywhere."))
      setBusy(null)
    }
  }

  return (
    <GlassCard>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Monitor className="w-4 h-4" />
          Sessions & Devices
        </CardTitle>
        <CardDescription>This app doesn&apos;t track individual devices - only whether other sessions exist</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert className="border-red-500/30 bg-red-500/10">
            <AlertTriangle className="h-4 w-4 text-red-600" />
            <AlertDescription className="text-red-700 dark:text-red-300">{error}</AlertDescription>
          </Alert>
        )}
        {success && (
          <Alert className="border-green-500/30 bg-green-500/10">
            <CheckCircle className="h-4 w-4 text-green-600" />
            <AlertDescription className="text-green-700 dark:text-green-300">{success}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap gap-3">
          <Button variant="destructive" onClick={handleRevoke} disabled={busy !== null}>
            {busy === "others" ? "Logging out other sessions..." : "Log Out of All Other Sessions"}
          </Button>
          <Button variant="destructive" onClick={handleLogoutEverywhere} disabled={busy !== null}>
            {busy === "everywhere" ? "Logging out everywhere..." : "Log Out Everywhere"}
          </Button>
        </div>
      </CardContent>
    </GlassCard>
  )
}
