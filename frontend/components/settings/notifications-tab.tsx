"use client"

import { useState } from "react"
import { Bell, Save, Info } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useAuth } from "@/contexts/auth-context"

export function NotificationsTab() {
  const { state: authState, updateProfile } = useAuth()
  const [enabled, setEnabled] = useState(authState.user?.preferences.notifications ?? true)
  const [financial, setFinancial] = useState(authState.user?.preferences.notificationChannels?.financial ?? true)
  const [family, setFamily] = useState(authState.user?.preferences.notificationChannels?.family ?? true)
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null)

  const handleSave = async () => {
    setIsSaving(true)
    setMessage(null)
    const result = await updateProfile({
      preferences: {
        currency: authState.user?.preferences.currency || "BDT",
        theme: authState.user?.preferences.theme || "system",
        language: authState.user?.preferences.language || "en",
        notifications: enabled,
        notificationChannels: { financial, family },
      },
    })
    setMessage(
      result.success
        ? { type: "success", text: "Notification settings updated!" }
        : { type: "error", text: result.error || "Failed to update notification settings" }
    )
    setIsSaving(false)
  }

  return (
    <GlassCard>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="w-4 h-4" />
          Notification Settings
        </CardTitle>
        <CardDescription>Control how and when you receive notifications</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label>All Notifications</Label>
            <p className="text-sm text-muted-foreground">Master switch - overrides the channels below when off</p>
          </div>
          <Switch checked={enabled} onCheckedChange={setEnabled} />
        </div>

        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label>Financial</Label>
            <p className="text-sm text-muted-foreground">Budget alerts, goal milestones, proactive spending alerts</p>
          </div>
          <Switch checked={financial} onCheckedChange={setFinancial} disabled={!enabled} />
        </div>

        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label>Family</Label>
            <p className="text-sm text-muted-foreground">Household invitations, shared goals, household alerts</p>
          </div>
          <Switch checked={family} onCheckedChange={setFamily} disabled={!enabled} />
        </div>

        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription>
            AI and Organization notification channels aren&apos;t available yet - this app has no AI-generated notifications, and
            organization features are out of scope for now.
          </AlertDescription>
        </Alert>

        <Button onClick={handleSave} disabled={isSaving} className="w-full">
          <Save className="w-4 h-4 mr-2" />
          {isSaving ? "Saving..." : "Save Notification Settings"}
        </Button>

        {message && <p className={`text-sm ${message.type === "success" ? "text-green-600" : "text-destructive"}`}>{message.text}</p>}
      </CardContent>
    </GlassCard>
  )
}
