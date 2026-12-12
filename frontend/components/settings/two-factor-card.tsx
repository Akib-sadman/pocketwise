"use client"

import { useState } from "react"
import Image from "next/image"
import { ShieldCheck, ShieldOff, KeyRound, AlertTriangle, CheckCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { useAuth } from "@/contexts/auth-context"
import { setupTwoFactor, enableTwoFactor, disableTwoFactor, regenerateRecoveryCodes, type TwoFactorSetup } from "@/lib/twofa-api"

function errorMessage(err: any, fallback: string): string {
  return err?.response?.data?.error?.message || fallback
}

export function TwoFactorCard() {
  const { state: authState, refreshUser } = useAuth()
  const [step, setStep] = useState<"idle" | "setup" | "disable" | "regenerate" | "regenerate-result">("idle")
  const [setupData, setSetupData] = useState<TwoFactorSetup | null>(null)
  const [codesSaved, setCodesSaved] = useState(false)
  const [code, setCode] = useState("")
  const [password, setPassword] = useState("")
  const [disableCode, setDisableCode] = useState("")
  const [regeneratePassword, setRegeneratePassword] = useState("")
  const [regenerateCode, setRegenerateCode] = useState("")
  const [newRecoveryCodes, setNewRecoveryCodes] = useState<string[]>([])
  const [newCodesSaved, setNewCodesSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const userId = authState.user?.id
  const enabled = authState.user?.twoFactorEnabled ?? false

  const startSetup = async () => {
    if (!userId) return
    setBusy(true)
    setError(null)
    try {
      const data = await setupTwoFactor(userId)
      setSetupData(data)
      setCodesSaved(false)
      setCode("")
      setStep("setup")
    } catch (err) {
      setError(errorMessage(err, "Could not start 2FA setup."))
    } finally {
      setBusy(false)
    }
  }

  const confirmEnable = async () => {
    if (!userId) return
    setBusy(true)
    setError(null)
    try {
      await enableTwoFactor(userId, code)
      await refreshUser()
      setStep("idle")
      setSetupData(null)
      setSuccess("Two-factor authentication is now enabled.")
    } catch (err) {
      setError(errorMessage(err, "Invalid code - check your authenticator app and try again."))
    } finally {
      setBusy(false)
    }
  }

  const confirmRegenerate = async () => {
    if (!userId) return
    setBusy(true)
    setError(null)
    try {
      const codes = await regenerateRecoveryCodes(userId, regeneratePassword, regenerateCode)
      setNewRecoveryCodes(codes)
      setNewCodesSaved(false)
      setStep("regenerate-result")
    } catch (err) {
      setError(errorMessage(err, "Could not regenerate recovery codes - check your password and code."))
    } finally {
      setBusy(false)
    }
  }

  const finishRegenerate = () => {
    setStep("idle")
    setRegeneratePassword("")
    setRegenerateCode("")
    setNewRecoveryCodes([])
    setNewCodesSaved(false)
    setSuccess("Your recovery codes have been regenerated. Old codes no longer work.")
  }

  const confirmDisable = async () => {
    if (!userId) return
    setBusy(true)
    setError(null)
    try {
      await disableTwoFactor(userId, password, disableCode)
      await refreshUser()
      setStep("idle")
      setPassword("")
      setDisableCode("")
      setSuccess("Two-factor authentication has been disabled.")
    } catch (err) {
      setError(errorMessage(err, "Could not disable 2FA - check your password and code."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassCard>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {enabled ? <ShieldCheck className="w-4 h-4 text-green-600" /> : <ShieldOff className="w-4 h-4" />}
          Two-Factor Authentication
          <Badge variant={enabled ? "default" : "secondary"}>{enabled ? "Enabled" : "Disabled"}</Badge>
        </CardTitle>
        <CardDescription>Require a code from an authenticator app when signing in</CardDescription>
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

        {step === "idle" && !enabled && (
          <Button onClick={startSetup} disabled={busy}>
            <KeyRound className="w-4 h-4 mr-2" />
            {busy ? "Starting setup..." : "Enable 2FA"}
          </Button>
        )}

        {step === "idle" && enabled && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep("regenerate")}>
              <KeyRound className="w-4 h-4 mr-2" />
              Regenerate recovery codes
            </Button>
            <Button variant="destructive" onClick={() => setStep("disable")}>
              <ShieldOff className="w-4 h-4 mr-2" />
              Disable 2FA
            </Button>
          </div>
        )}

        {step === "setup" && setupData && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>1. Scan this QR code with your authenticator app</Label>
              <Image
                src={setupData.qrCodeDataUrl}
                alt="2FA setup QR code"
                width={192}
                height={192}
                unoptimized
                className="w-48 h-48 border rounded-lg"
              />
              <p className="text-xs text-muted-foreground">Can&apos;t scan? Enter this key manually: <code className="font-mono">{setupData.secret}</code></p>
            </div>

            <div className="space-y-2">
              <Label>2. Save your recovery codes</Label>
              <p className="text-xs text-muted-foreground">Each code can be used once if you lose access to your authenticator app. They won&apos;t be shown again.</p>
              <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted p-3 font-mono text-sm">
                {setupData.recoveryCodes.map((c) => (
                  <span key={c}>{c}</span>
                ))}
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={codesSaved} onChange={(e) => setCodesSaved(e.target.checked)} />
                I&apos;ve saved these recovery codes somewhere safe
              </label>
            </div>

            <div className="space-y-2">
              <Label htmlFor="totp-code">3. Enter the 6-digit code from your app</Label>
              <Input id="totp-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" maxLength={10} />
            </div>

            <div className="flex gap-2">
              <Button onClick={confirmEnable} disabled={busy || !codesSaved || !code}>
                {busy ? "Verifying..." : "Verify & Enable"}
              </Button>
              <Button variant="outline" onClick={() => { setStep("idle"); setSetupData(null) }}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {step === "disable" && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="disable-password">Current Password</Label>
              <Input id="disable-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="disable-code">6-digit code from your authenticator app</Label>
              <Input id="disable-code" value={disableCode} onChange={(e) => setDisableCode(e.target.value)} />
            </div>
            <div className="flex gap-2">
              <Button variant="destructive" onClick={confirmDisable} disabled={busy || !password || !disableCode}>
                {busy ? "Disabling..." : "Confirm Disable"}
              </Button>
              <Button variant="outline" onClick={() => setStep("idle")}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {step === "regenerate" && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">This replaces all of your existing recovery codes with a new set. Your old codes will stop working immediately.</p>
            <div className="space-y-2">
              <Label htmlFor="regenerate-password">Current Password</Label>
              <Input id="regenerate-password" type="password" value={regeneratePassword} onChange={(e) => setRegeneratePassword(e.target.value)} autoComplete="current-password" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="regenerate-code">6-digit code from your authenticator app</Label>
              <Input id="regenerate-code" value={regenerateCode} onChange={(e) => setRegenerateCode(e.target.value)} />
            </div>
            <div className="flex gap-2">
              <Button onClick={confirmRegenerate} disabled={busy || !regeneratePassword || !regenerateCode}>
                {busy ? "Regenerating..." : "Regenerate Codes"}
              </Button>
              <Button variant="outline" onClick={() => { setStep("idle"); setRegeneratePassword(""); setRegenerateCode("") }}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {step === "regenerate-result" && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Your new recovery codes</Label>
              <p className="text-xs text-muted-foreground">Each code can be used once if you lose access to your authenticator app. They won&apos;t be shown again.</p>
              <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted p-3 font-mono text-sm">
                {newRecoveryCodes.map((c) => (
                  <span key={c}>{c}</span>
                ))}
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={newCodesSaved} onChange={(e) => setNewCodesSaved(e.target.checked)} />
                I&apos;ve saved these recovery codes somewhere safe
              </label>
            </div>
            <Button onClick={finishRegenerate} disabled={!newCodesSaved}>
              Done
            </Button>
          </div>
        )}
      </CardContent>
    </GlassCard>
  )
}
