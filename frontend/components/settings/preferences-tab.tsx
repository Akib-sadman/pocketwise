"use client"

import { useState } from "react"
import { Palette, Sun, Moon, Monitor, Save } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { useAuth } from "@/contexts/auth-context"
import { useTheme } from "@/contexts/theme-context"
import { usePerformance } from "@/contexts/performance-context"
import { LANGUAGE_OPTIONS } from "@/lib/languages"

export function PreferencesTab() {
  const { state: authState, updateProfile } = useAuth()
  const { setTheme } = useTheme()
  const { reducedMotionOverride, setReducedMotionOverride, performanceMode, setPerformanceMode } = usePerformance()
  const [theme, setThemeForm] = useState<"light" | "dark" | "system">(authState.user?.preferences.theme || "system")
  const [language, setLanguage] = useState(authState.user?.preferences.language || "en")
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null)

  const handleSave = async () => {
    setIsSaving(true)
    setMessage(null)
    const result = await updateProfile({
      preferences: {
        currency: authState.user?.preferences.currency || "BDT",
        notifications: authState.user?.preferences.notifications ?? true,
        theme,
        language,
      },
    })
    setTheme(theme)
    setMessage(
      result.success
        ? { type: "success", text: "Preferences updated successfully!" }
        : { type: "error", text: result.error || "Failed to update preferences" }
    )
    setIsSaving(false)
  }

  return (
    <GlassCard>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Palette className="w-4 h-4" />
          App Preferences
        </CardTitle>
        <CardDescription>Customize your app experience</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-3">
          <Label>Theme</Label>
          <div className="flex items-center gap-3">
            <Button variant={theme === "light" ? "default" : "outline"} size="sm" onClick={() => setThemeForm("light")} className="flex items-center gap-2">
              <Sun className="w-4 h-4" />
              Light
            </Button>
            <Button variant={theme === "dark" ? "default" : "outline"} size="sm" onClick={() => setThemeForm("dark")} className="flex items-center gap-2">
              <Moon className="w-4 h-4" />
              Dark
            </Button>
            <Button variant={theme === "system" ? "default" : "outline"} size="sm" onClick={() => setThemeForm("system")} className="flex items-center gap-2">
              <Monitor className="w-4 h-4" />
              System
            </Button>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="reduce-motion">Reduce Motion</Label>
              <p className="text-sm text-muted-foreground">Turns off chart animations across the app, on top of your system setting</p>
            </div>
            <Switch id="reduce-motion" checked={reducedMotionOverride} onCheckedChange={setReducedMotionOverride} />
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="performance-mode">Performance Mode</Label>
              <p className="text-sm text-muted-foreground">Also turns off chart animations for better performance</p>
            </div>
            <Switch id="performance-mode" checked={performanceMode} onCheckedChange={setPerformanceMode} />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="language">Language</Label>
          <Select value={language} onValueChange={setLanguage}>
            <SelectTrigger id="language">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANGUAGE_OPTIONS.map((l) => (
                <SelectItem key={l.value} value={l.value}>
                  {l.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Currently translates the main navigation and header - English and বাংলা (Bengali) only for now, other
            languages fall back to English until translated.
          </p>
        </div>

        <Button onClick={handleSave} disabled={isSaving} className="w-full">
          <Save className="w-4 h-4 mr-2" />
          {isSaving ? "Saving..." : "Save Preferences"}
        </Button>

        {message && <p className={`text-sm ${message.type === "success" ? "text-green-600" : "text-destructive"}`}>{message.text}</p>}
      </CardContent>
    </GlassCard>
  )
}
