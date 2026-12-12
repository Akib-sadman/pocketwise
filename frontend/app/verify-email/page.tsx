"use client"

import { Suspense, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import axios from "axios"
import { CheckCircle, Wallet, XCircle } from "lucide-react"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/contexts/auth-context"
import { toast } from "@/hooks/use-toast"
import { API_BASE } from "@/lib/api-base"

const base = API_BASE

function VerifyEmailBody() {
  const searchParams = useSearchParams()
  const token = searchParams.get("token")
  const [status, setStatus] = useState<"pending" | "success" | "error">("pending")
  const [error, setError] = useState("")
  const { state: authState } = useAuth()
  const [resending, setResending] = useState(false)
  const [resent, setResent] = useState(false)

  const handleResend = async () => {
    if (resending) return
    setResending(true)
    try {
      await axios.post(`${base}/api/v1/auth/resend-verification`, {}, { withCredentials: true })
      setResent(true)
      toast({ title: "Verification email sent", description: "Check your inbox for a fresh link." })
    } catch (err: any) {
      toast({ title: "Couldn't resend", description: err?.response?.data?.error?.message || "Please try again.", variant: "destructive" })
    } finally {
      setResending(false)
    }
  }
  const attempted = useRef(false)

  useEffect(() => {
    if (attempted.current) return
    attempted.current = true
    if (!token) {
      setStatus("error")
      setError("This link is missing its verification token.")
      return
    }
    axios
      .post(`${base}/api/v1/auth/verify-email`, { token })
      .then(() => setStatus("success"))
      .catch((err) => {
        setStatus("error")
        setError(err?.response?.data?.error?.message || "This verification link is invalid or has expired.")
      })
  }, [token])

  return (
    <GlassCard strong className="shadow-xl">
      <CardHeader className="space-y-1 pb-6">
        <CardTitle className="text-2xl font-semibold text-center">Email Verification</CardTitle>
        <CardDescription className="text-center">
          {status === "pending" && "Verifying your email..."}
          {status === "success" && "Your email is verified."}
          {status === "error" && "We couldn't verify your email."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {status === "success" && (
          <Alert className="border-success/50 bg-success/10">
            <CheckCircle className="h-4 w-4" />
            <AlertDescription>Thanks for confirming your email address.</AlertDescription>
          </Alert>
        )}
        {status === "error" && (
          <Alert className="border-destructive/50 bg-destructive/10">
            <XCircle className="h-4 w-4" />
            <AlertDescription className="text-destructive">{error}</AlertDescription>
          </Alert>
        )}
        {status === "error" && authState.isAuthenticated && (
          <div className="mt-4 text-center">
            {resent ? (
              <p className="text-sm text-muted-foreground">A new link is on its way - check your inbox.</p>
            ) : (
              <Button variant="outline" onClick={handleResend} disabled={resending}>
                {resending ? "Sending..." : "Resend verification email"}
              </Button>
            )}
          </div>
        )}
        <div className="mt-6 text-center">
          <Link href="/" className="text-sm font-medium text-primary hover:text-primary transition-colors">
            Go to Pocketwise
          </Link>
        </div>
      </CardContent>
    </GlassCard>
  )
}

export default function VerifyEmailPage() {
  return (
    <main className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-4">
          <div className="w-16 h-16 bg-primary rounded-2xl flex items-center justify-center mx-auto">
            <Wallet className="w-8 h-8 text-white" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-foreground">Pocketwise</h1>
          </div>
        </div>
        <Suspense fallback={null}>
          <VerifyEmailBody />
        </Suspense>
      </div>
    </main>
  )
}
