"use client"

import { useState } from "react"
import { CheckCircle, Mail } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useAuth } from "@/contexts/auth-context"
import { API_BASE } from "@/lib/api-base"

const base = API_BASE

function errorMessage(err: any, fallback: string): string {
  return err?.response?.data?.error?.message || fallback
}

export function EmailVerificationCard() {
  const { state: authState } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  if (!authState.user || authState.user.emailVerified) return null

  const handleResend = async () => {
    setBusy(true)
    setError(null)
    try {
      const axios = (await import("axios")).default
      await axios.post(`${base}/api/v1/auth/resend-verification`, {}, { withCredentials: true })
      setSent(true)
    } catch (err: any) {
      setError(errorMessage(err, "Could not send verification email."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassCard>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mail className="w-4 h-4" />
          Verify Your Email
        </CardTitle>
        <CardDescription>{authState.user.email} hasn&apos;t been verified yet</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert className="border-red-500/30 bg-red-500/10">
            <AlertDescription className="text-red-700 dark:text-red-300">{error}</AlertDescription>
          </Alert>
        )}
        {sent ? (
          <Alert className="border-green-500/30 bg-green-500/10">
            <CheckCircle className="h-4 w-4 text-green-600" />
            <AlertDescription className="text-green-700 dark:text-green-300">
              Verification email sent - check your inbox. It&apos;s valid for 24 hours.
            </AlertDescription>
          </Alert>
        ) : (
          <Button variant="outline" onClick={handleResend} disabled={busy}>
            {busy ? "Sending..." : "Resend Verification Email"}
          </Button>
        )}
      </CardContent>
    </GlassCard>
  )
}
