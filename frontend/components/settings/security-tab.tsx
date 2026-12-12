"use client"

import { useState } from "react"
import { Eye, EyeOff, Lock, AlertTriangle, CheckCircle, X, Shield } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useAuth } from "@/contexts/auth-context"
import { TwoFactorCard } from "./two-factor-card"
import { SessionsCard } from "./sessions-card"
import { AuditLogCard } from "./audit-log-card"
import { EmailVerificationCard } from "./email-verification-card"

export function SecurityTab() {
  const { changePassword } = useAuth()
  const [passwordForm, setPasswordForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" })
  const [showPasswords, setShowPasswords] = useState({ current: false, new: false, confirm: false })
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null)

  const handlePasswordChange = async () => {
    setIsSaving(true)
    setMessage(null)
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setMessage({ type: "error", text: "New passwords do not match" })
      return setIsSaving(false)
    }
    if (passwordForm.newPassword.length < 8) {
      setMessage({ type: "error", text: "New password must be at least 8 characters" })
      return setIsSaving(false)
    }
    const result = await changePassword(passwordForm.currentPassword, passwordForm.newPassword)
    if (!result.success) {
      setMessage({ type: "error", text: result.error || "Failed to change password" })
      return setIsSaving(false)
    }
    setMessage({ type: "success", text: "Password changed successfully!" })
    setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" })
    setIsSaving(false)
  }

  const togglePasswordVisibility = (field: "current" | "new" | "confirm") => setShowPasswords((prev) => ({ ...prev, [field]: !prev[field] }))

  return (
    <div className="space-y-4">
      <EmailVerificationCard />

      <GlassCard>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Shield className="w-4 h-4" />
            Password
          </CardTitle>
          <CardDescription>Change your account password</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="current-password">Current Password</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
              <Input id="current-password" type={showPasswords.current ? "text" : "password"} value={passwordForm.currentPassword} onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })} placeholder="Enter current password" className="pl-10 pr-10" autoComplete="current-password" />
              <button
                type="button"
                onClick={() => togglePasswordVisibility("current")}
                aria-label={showPasswords.current ? "Hide current password" : "Show current password"}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
              >
                {showPasswords.current ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-password">New Password</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
              <Input id="new-password" type={showPasswords.new ? "text" : "password"} value={passwordForm.newPassword} onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })} placeholder="Enter new password" className="pl-10 pr-10" autoComplete="new-password" />
              <button
                type="button"
                onClick={() => togglePasswordVisibility("new")}
                aria-label={showPasswords.new ? "Hide new password" : "Show new password"}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
              >
                {showPasswords.new ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm-password">Confirm New Password</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
              <Input id="confirm-password" type={showPasswords.confirm ? "text" : "password"} value={passwordForm.confirmPassword} onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })} placeholder="Confirm new password" className="pl-10 pr-10" autoComplete="new-password" />
              <button
                type="button"
                onClick={() => togglePasswordVisibility("confirm")}
                aria-label={showPasswords.confirm ? "Hide confirm password" : "Show confirm password"}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
              >
                {showPasswords.confirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <Button onClick={handlePasswordChange} disabled={isSaving || !passwordForm.currentPassword || !passwordForm.newPassword || !passwordForm.confirmPassword} className="w-full">
            <Lock className="w-4 h-4 mr-2" />
            {isSaving ? "Changing Password..." : "Change Password"}
          </Button>
        </CardContent>
      </GlassCard>

      <TwoFactorCard />

      <SessionsCard />

      <AuditLogCard />

      {message && (
        <Alert className={message.type === "success" ? "border-green-500/30 bg-green-500/10" : "border-red-500/30 bg-red-500/10"}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {message.type === "success" ? <CheckCircle className="h-4 w-4 text-green-600" /> : <AlertTriangle className="h-4 w-4 text-red-600" />}
              <AlertDescription className={message.type === "success" ? "text-green-700 dark:text-green-300" : "text-red-700 dark:text-red-300"}>{message.text}</AlertDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setMessage(null)}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        </Alert>
      )}
    </div>
  )
}
