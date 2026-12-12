"use client"

import { useEffect } from "react"
import { AlertTriangle, Wallet } from "lucide-react"
import { Button } from "@/components/ui/button"
import { GlassCard } from "@/components/ui/glass-card"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export default function GlobalErrorBoundary({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Unhandled render error:", error)
  }, [error])

  return (
    <main className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-4">
          <div className="w-16 h-16 bg-primary rounded-2xl flex items-center justify-center mx-auto">
            <Wallet className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-foreground">Pocketwise</h1>
        </div>

        <GlassCard strong className="shadow-xl">
          <CardHeader className="space-y-1 pb-6">
            <CardTitle className="flex items-center justify-center gap-2 text-2xl font-semibold">
              <AlertTriangle className="w-5 h-5 text-destructive" />
              Something went wrong
            </CardTitle>
            <CardDescription className="text-center">
              An unexpected error occurred. Your data is safe - try again, or head back to the dashboard.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Button onClick={reset} className="w-full bg-primary hover:bg-primary/90 text-white">
              Try Again
            </Button>
            <Button variant="outline" className="w-full" onClick={() => { window.location.href = "/" }}>
              Go to Dashboard
            </Button>
          </CardContent>
        </GlassCard>
      </div>
    </main>
  )
}
