"use client"

import { useState } from "react"
import { Mail, Camera, Save, CheckCircle, AlertTriangle, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useAuth } from "@/contexts/auth-context"

export function ProfileTab() {
  const { state: authState, updateProfile } = useAuth()
  const [profileForm, setProfileForm] = useState({ name: authState.user?.name || "", email: authState.user?.email || "" })
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null)

  if (!authState.user) return null

  const handleProfileSave = async () => {
    setIsSaving(true)
    setMessage(null)
    const result = await updateProfile({ name: profileForm.name, email: profileForm.email })
    setMessage(result.success ? { type: "success", text: "Profile updated successfully!" } : { type: "error", text: result.error || "Failed to update profile" })
    setIsSaving(false)
  }

  const generateNewAvatar = async () => {
    const newSeed = Math.random().toString(36).substring(7)
    const result = await updateProfile({ avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${newSeed}` })
    setMessage(result.success ? { type: "success", text: "Avatar updated!" } : { type: "error", text: result.error || "Failed to update avatar" })
  }

  return (
    <div className="space-y-4">
      <GlassCard>
        <CardHeader>
          <CardTitle className="text-lg">Profile Picture</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-4">
            <Avatar className="w-20 h-20">
              <AvatarImage src={authState.user.avatar || "/placeholder.svg"} alt={authState.user.name} />
              <AvatarFallback className="text-lg">
                {authState.user.name.split(" ").map((n) => n[0]).join("").toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Click to generate a new avatar</p>
              <Button variant="outline" size="sm" onClick={generateNewAvatar} className="flex items-center gap-2">
                <Camera className="w-4 h-4" />
                Generate New Avatar
              </Button>
            </div>
          </div>
        </CardContent>
      </GlassCard>

      <GlassCard>
        <CardHeader>
          <CardTitle className="text-lg">Personal Information</CardTitle>
          <CardDescription>Update your basic account information</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="profile-name">Full Name</Label>
            <Input id="profile-name" value={profileForm.name} onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })} placeholder="Enter your full name" autoComplete="name" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="profile-email">Email Address</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
              <Input id="profile-email" type="email" value={profileForm.email} onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })} placeholder="Enter your email" className="pl-10" autoComplete="email" />
            </div>
          </div>
          <div className="text-xs text-muted-foreground">Member since {new Date(authState.user.createdAt).toLocaleDateString()}</div>
          <Button onClick={handleProfileSave} disabled={isSaving} className="w-full">
            <Save className="w-4 h-4 mr-2" />
            {isSaving ? "Saving..." : "Save Profile"}
          </Button>
        </CardContent>
      </GlassCard>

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
