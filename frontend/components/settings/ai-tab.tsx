"use client"

import { useState } from "react"
import axios from "axios"
import { Eraser, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useAuth } from "@/contexts/auth-context"
import { API_BASE } from "@/lib/api-base"

export function AiTab() {
  const { state: authState } = useAuth()
  const [showConfirm, setShowConfirm] = useState(false)
  const [isClearing, setIsClearing] = useState(false)
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null)

  const handleClear = async () => {
    if (!authState.user) return
    setIsClearing(true)
    setMessage(null)
    try {
      const base = API_BASE
      const res = await axios.delete(`${base}/api/v1/ai/conversations`, { withCredentials: true })
      setMessage({ type: "success", text: `Cleared ${res.data.data.deletedCount} conversation${res.data.data.deletedCount === 1 ? "" : "s"}.` })
    } catch (err: any) {
      setMessage({ type: "error", text: err?.response?.data?.error?.message || "Could not clear conversation history." })
    } finally {
      setIsClearing(false)
      setShowConfirm(false)
    }
  }

  return (
    <div className="space-y-4">
      <GlassCard>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Eraser className="w-4 h-4" />
            AI Privacy
          </CardTitle>
          <CardDescription>Manage the data your conversations with the AI assistant leave behind</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button variant="destructive" onClick={() => setShowConfirm(true)} disabled={isClearing}>
            <Eraser className="w-4 h-4 mr-2" />
            Clear AI Conversation History
          </Button>
          {message && <p className={`text-sm ${message.type === "success" ? "text-green-600" : "text-destructive"}`}>{message.text}</p>}

          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              Data retention controls and an AI-enabled toggle aren&apos;t available yet - this app has no backend concept for
              either today.
            </AlertDescription>
          </Alert>
        </CardContent>
      </GlassCard>

      <AlertDialog open={showConfirm} onOpenChange={setShowConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="w-5 h-5" />
              Clear AI Conversation History
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes every conversation you&apos;ve had with the AI assistant. Any transactions you already
              confirmed from a proposal are not affected - only the chat history itself. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleClear} disabled={isClearing} className="bg-red-600 hover:bg-red-700">
              {isClearing ? "Clearing..." : "Yes, Clear History"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
