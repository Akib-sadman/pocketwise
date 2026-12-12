"use client"

import type React from "react"

import { useState, useEffect } from "react"
import {
  User,
  Mail,
  Camera,
  Save,
  Eye,
  EyeOff,
  Lock,
  Trash2,
  Palette,
  Bell,
  Sun,
  Moon,
  AlertTriangle,
  CheckCircle,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Progress } from "@/components/ui/progress"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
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
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useAuth } from "../contexts/auth-context"
import { useExpense } from "../contexts/expense-context"
import { useTheme } from "../contexts/theme-context"
import { usePerformance } from "../contexts/performance-context"
import { CURRENCIES } from "@/lib/currencies"
import { useMonthExpenses } from "@/hooks/use-month-expenses"

interface ProfileSettingsModalProps {
  trigger?: React.ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
  initialTab?: "profile" | "preferences" | "notifications" | "security"
  visibleTabs?: Array<"profile" | "preferences" | "notifications" | "security">
}

export default function ProfileSettingsModal({ trigger, open, onOpenChange, initialTab = "profile", visibleTabs = ["profile", "preferences", "notifications", "security"] }: ProfileSettingsModalProps) {
  const { state: authState, updateProfile, changePassword, deleteAccount } = useAuth()
  const { state: expenseState, setBudgets } = useExpense()
  const { setTheme } = useTheme()
  const { reducedMotionOverride, setReducedMotionOverride, performanceMode, setPerformanceMode } = usePerformance()
  const [activeTab, setActiveTab] = useState(initialTab)
  const [isSaving, setIsSaving] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [deletePassword, setDeletePassword] = useState("")
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false,
  })
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null)

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab)
    }
  }, [open, initialTab])

  const [profileForm, setProfileForm] = useState({
    name: authState.user?.name || "",
    email: authState.user?.email || "",
  })

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  })

  const [preferencesForm, setPreferencesForm] = useState({
    theme: (authState.user?.preferences.theme as "light" | "dark") || "light",
    currency: authState.user?.preferences.currency || "BDT",
    monthlyBudgetGoal: expenseState.totalBudget || 380000,
  })

  const [notificationForm, setNotificationForm] = useState<{
    emailNotifications: boolean
    dailySummary: boolean
    weeklySummary: boolean
    budgetAlerts: boolean
    billReminders: boolean
  }>({
    emailNotifications: authState.user?.preferences.notifications ?? true,
    dailySummary: true,
    weeklySummary: true,
    budgetAlerts: true,
    billReminders: true,
  })

  const currencies = CURRENCIES

  const currentCurrency = currencies.find((c) => c.value === preferencesForm.currency)
  const totalExpenses = useMonthExpenses()
  const budgetProgress =
    preferencesForm.monthlyBudgetGoal > 0 ? (totalExpenses / preferencesForm.monthlyBudgetGoal) * 100 : 0

  const clearMessage = () => setMessage(null)

  const handleProfileSave = async () => {
    setIsSaving(true)
    clearMessage()

    try {
      const result = await updateProfile({
        name: profileForm.name,
        email: profileForm.email,
      })

      if (result.success) {
        setMessage({ type: "success", text: "Profile updated successfully!" })
      } else {
        setMessage({ type: "error", text: result.error || "Failed to update profile" })
      }
    } catch (error) {
      console.error("Unexpected error saving profile:", error)
      setMessage({ type: "error", text: "An unexpected error occurred" })
    } finally {
      setIsSaving(false)
    }
  }

  const handlePasswordChange = async () => {
    setIsSaving(true)
    clearMessage()

    try {
      if (passwordForm.newPassword !== passwordForm.confirmPassword) {
        setMessage({ type: "error", text: "New passwords do not match" })
        setIsSaving(false)
        return
      }

      if (passwordForm.newPassword.length < 8) {
        setMessage({ type: "error", text: "New password must be at least 8 characters" })
        setIsSaving(false)
        return
      }

      const result = await changePassword(passwordForm.currentPassword, passwordForm.newPassword)
      if (!result.success) {
        setMessage({ type: "error", text: result.error || "Failed to change password" })
        setIsSaving(false)
        return
      }

      setMessage({ type: "success", text: "Password changed successfully!" })
      setPasswordForm({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      })
    } catch (error) {
      console.error("Unexpected error changing password:", error)
      setMessage({ type: "error", text: "Failed to change password" })
    } finally {
      setIsSaving(false)
    }
  }

  const handlePreferencesSave = async () => {
    setIsSaving(true)
    clearMessage()

    try {
      const result = await updateProfile({
        preferences: {
          ...authState.user?.preferences,
          theme: preferencesForm.theme as "light" | "dark",
          currency: preferencesForm.currency,
          notifications: notificationForm.emailNotifications,
          language: authState.user?.preferences.language || "en",
        },
      })

      setTheme(preferencesForm.theme as any)

      const newBudgets = { ...expenseState.budgets }
      const totalCurrentBudget = Object.values(newBudgets).reduce((sum, budget) => sum + budget, 0)
      const ratio = totalCurrentBudget > 0 ? preferencesForm.monthlyBudgetGoal / totalCurrentBudget : 0

      if (ratio > 0) {
        Object.keys(newBudgets).forEach((category) => {
          newBudgets[category] = Math.round(newBudgets[category] * ratio)
        })
        setBudgets(newBudgets)
      }

      if (result.success) {
        setMessage({ type: "success", text: "Preferences updated successfully!" })
      } else {
        setMessage({ type: "error", text: result.error || "Failed to update preferences" })
      }
    } catch (error) {
      console.error("Unexpected error saving preferences:", error)
      setMessage({ type: "error", text: "An unexpected error occurred" })
    } finally {
      setIsSaving(false)
    }
  }

  const handleDeleteAccount = async () => {
    setIsSaving(true)
    try {
      const result = await deleteAccount(deletePassword)
      if (!result.success) {
        setMessage({ type: "error", text: result.error || "Failed to delete account" })
        setIsSaving(false)
        return
      }
      setShowDeleteDialog(false)
      onOpenChange?.(false)
    } catch (error) {
      console.error("Unexpected error deleting account:", error)
      setMessage({ type: "error", text: "Failed to delete account" })
      setIsSaving(false)
    }
  }

  const generateNewAvatar = async () => {
    const newSeed = Math.random().toString(36).substring(7)
    const newAvatar = `https://api.dicebear.com/7.x/avataaars/svg?seed=${newSeed}`
    const result = await updateProfile({ avatar: newAvatar })
    setMessage(
      result.success
        ? { type: "success", text: "Avatar updated!" }
        : { type: "error", text: result.error || "Failed to update avatar" }
    )
  }

  const togglePasswordVisibility = (field: "current" | "new" | "confirm") => {
    setShowPasswords((prev) => ({
      ...prev,
      [field]: !prev[field],
    }))
  }

  if (!authState.user) return null

  const tabIsVisible = (tab: string) => visibleTabs.includes(tab as any)

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
        <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <User className="w-5 h-5 text-primary" />
              Profile & Settings
            </DialogTitle>
            <DialogDescription>Manage your account, preferences, and settings</DialogDescription>
          </DialogHeader>

          <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as typeof activeTab)} className="w-full">
            <TabsList className={`grid w-full ${visibleTabs.length === 1 ? "grid-cols-1" : visibleTabs.length === 2 ? "grid-cols-2" : visibleTabs.length === 3 ? "grid-cols-3" : "grid-cols-4"}`}>
              {tabIsVisible("profile") && <TabsTrigger value="profile">Profile</TabsTrigger>}
              {tabIsVisible("preferences") && <TabsTrigger value="preferences">Preferences</TabsTrigger>}
              {tabIsVisible("notifications") && <TabsTrigger value="notifications">Notifications</TabsTrigger>}
              {tabIsVisible("security") && <TabsTrigger value="security">Security</TabsTrigger>}
            </TabsList>

            {}
            {tabIsVisible("profile") && (
              <TabsContent value="profile" className="space-y-4">
                {}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">Profile Picture</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center gap-4">
                      <Avatar className="w-20 h-20">
                        <AvatarImage src={authState.user.avatar || "/placeholder.svg"} alt={authState.user.name} />
                        <AvatarFallback className="text-lg">
                          {authState.user.name
                            .split(" ")
                            .map((n) => n[0])
                            .join("")
                            .toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="space-y-2">
                        <p className="text-sm text-muted-foreground">Click to generate a new avatar</p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={generateNewAvatar}
                          className="flex items-center gap-2"
                        >
                          <Camera className="w-4 h-4" />
                          Generate New Avatar
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">Personal Information</CardTitle>
                    <CardDescription>Update your basic account information</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="profile-name">Full Name</Label>
                      <Input
                        id="profile-name"
                        value={profileForm.name}
                        onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                        placeholder="Enter your full name"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="profile-email">Email Address</Label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
                        <Input
                          id="profile-email"
                          type="email"
                          value={profileForm.email}
                          onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                          placeholder="Enter your email"
                          className="pl-10"
                        />
                      </div>
                    </div>

                    <div className="text-xs text-muted-foreground">
                      Member since {new Date(authState.user.createdAt).toLocaleDateString()}
                    </div>

                    <Button
                      onClick={handleProfileSave}
                      disabled={isSaving}
                      className="w-full bg-primary hover:bg-primary/90"
                    >
                      {isSaving ? (
                        <div className="flex items-center">
                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                          Saving...
                        </div>
                      ) : (
                        <>
                          <Save className="w-4 h-4 mr-2" />
                          Save Profile
                        </>
                      )}
                    </Button>
                  </CardContent>
                </Card>
              </TabsContent>
            )}

            {}
            {tabIsVisible("preferences") && (
              <TabsContent value="preferences" className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Palette className="w-4 h-4" />
                      App Preferences
                    </CardTitle>
                    <CardDescription>Customize your app experience</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    {}
                    <div className="space-y-3">
                      <Label>Theme</Label>
                      <div className="flex items-center space-x-4">
                        <Button
                          variant={preferencesForm.theme === "light" ? "default" : "outline"}
                          size="sm"
                          onClick={() => setPreferencesForm({ ...preferencesForm, theme: "light" })}
                          className="flex items-center gap-2"
                        >
                          <Sun className="w-4 h-4" />
                          Light
                        </Button>
                        <Button
                          variant={preferencesForm.theme === "dark" ? "default" : "outline"}
                          size="sm"
                          onClick={() => setPreferencesForm({ ...preferencesForm, theme: "dark" })}
                          className="flex items-center gap-2"
                        >
                          <Moon className="w-4 h-4" />
                          Dark
                        </Button>
                      </div>
                    </div>

                    {}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                          <Label htmlFor="reduce-motion">Reduce Motion</Label>
                          <p className="text-sm text-muted-foreground">Minimize animations, on top of your system setting</p>
                        </div>
                        <Switch
                          id="reduce-motion"
                          checked={reducedMotionOverride}
                          onCheckedChange={setReducedMotionOverride}
                        />
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                          <Label htmlFor="performance-mode">Performance Mode</Label>
                          <p className="text-sm text-muted-foreground">Reduce visual effects for better performance</p>
                        </div>
                        <Switch
                          id="performance-mode"
                          checked={performanceMode}
                          onCheckedChange={setPerformanceMode}
                        />
                      </div>
                    </div>

                    {}
                    <div className="space-y-2">
                      <Label htmlFor="currency">Default Currency</Label>
                      <Select
                        value={preferencesForm.currency}
                        onValueChange={(value) => setPreferencesForm({ ...preferencesForm, currency: value })}
                      >
                        <SelectTrigger id="currency">
                          <SelectValue placeholder="Select currency" />
                        </SelectTrigger>
                        <SelectContent>
                          {currencies.map((currency) => (
                            <SelectItem key={currency.value} value={currency.value}>
                              {currency.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {}
                    <div className="space-y-3">
                      <Label htmlFor="budget-goal">Monthly Budget Goal</Label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground font-medium">
                          {currentCurrency?.symbol}
                        </span>
                        <Input
                          id="budget-goal"
                          type="number"
                          value={preferencesForm.monthlyBudgetGoal}
                          onChange={(e) =>
                            setPreferencesForm({
                              ...preferencesForm,
                              monthlyBudgetGoal: Number.parseFloat(e.target.value) || 0,
                            })
                          }
                          className="pl-8"
                          placeholder="0"
                        />
                      </div>

                      {}
                      <div className="space-y-2">
                        <div className="flex justify-between text-sm"><span>Current Month Progress</span><span className={budgetProgress > 100 ? "text-red-600 font-medium" : "text-muted-foreground"}>{budgetProgress.toFixed(1)}%</span></div>
                        <Progress value={Math.min(budgetProgress, 100)} className={`h-2 ${budgetProgress > 100 ? "bg-red-500/10" : ""}`} />
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>
                            Spent: {currentCurrency?.symbol}
                            {totalExpenses.toLocaleString()}
                          </span>
                          <span>
                            Goal: {currentCurrency?.symbol}
                            {preferencesForm.monthlyBudgetGoal.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <Button
                      onClick={handlePreferencesSave}
                      disabled={isSaving}
                      className="w-full bg-primary hover:bg-primary/90"
                    >
                      {isSaving ? (
                        <div className="flex items-center">
                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                          Saving...
                        </div>
                      ) : (
                        <>
                          <Save className="w-4 h-4 mr-2" />
                          Save Preferences
                        </>
                      )}
                    </Button>
                  </CardContent>
                </Card>
              </TabsContent>
            )}

            {}
            {tabIsVisible("notifications") && (
              <TabsContent value="notifications" className="space-y-4">
                <Card>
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
                        <Label>Email Notifications</Label>
                        <p className="text-sm text-muted-foreground">Receive notifications via email</p>
                      </div>
                      <Switch
                        checked={notificationForm.emailNotifications}
                        onCheckedChange={(checked) => setNotificationForm({ ...notificationForm, emailNotifications: checked })}
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label>Daily Summary</Label>
                        <p className="text-sm text-muted-foreground">Daily spending summary at 9 PM</p>
                      </div>
                      <Switch checked={notificationForm.dailySummary} onCheckedChange={(checked) => setNotificationForm({ ...notificationForm, dailySummary: checked })} disabled={!notificationForm.emailNotifications} />
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label>Weekly Summary</Label>
                        <p className="text-sm text-muted-foreground">Weekly spending report every Sunday</p>
                      </div>
                      <Switch checked={notificationForm.weeklySummary} onCheckedChange={(checked) => setNotificationForm({ ...notificationForm, weeklySummary: checked })} disabled={!notificationForm.emailNotifications} />
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label>Budget Alerts</Label>
                        <p className="text-sm text-muted-foreground">Alerts when approaching budget limits</p>
                      </div>
                      <Switch checked={notificationForm.budgetAlerts} onCheckedChange={(checked) => setNotificationForm({ ...notificationForm, budgetAlerts: checked })} disabled={!notificationForm.emailNotifications} />
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label>Bill Reminders</Label>
                        <p className="text-sm text-muted-foreground">Reminders for upcoming bill payments</p>
                      </div>
                      <Switch checked={notificationForm.billReminders} onCheckedChange={(checked) => setNotificationForm({ ...notificationForm, billReminders: checked })} disabled={!notificationForm.emailNotifications} />
                    </div>

                    <Button onClick={handlePreferencesSave} disabled={isSaving} className="w-full bg-primary hover:bg-primary/90">
                      {isSaving ? (
                        <div className="flex items-center">
                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                          Saving...
                        </div>
                      ) : (
                        <>
                          <Save className="w-4 h-4 mr-2" />
                          Save Notification Settings
                        </>
                      )}
                    </Button>
                  </CardContent>
                </Card>
              </TabsContent>
            )}

            {}
            {tabIsVisible("security") && (
              <TabsContent value="security" className="space-y-4">
                {}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Lock className="w-4 h-4" />
                      Change Password
                    </CardTitle>
                    <CardDescription>Update your account password</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="current-password">Current Password</Label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
                        <Input
                          id="current-password"
                          type={showPasswords.current ? "text" : "password"}
                          value={passwordForm.currentPassword}
                          onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
                          placeholder="Enter current password"
                          className="pl-10 pr-10"
                        />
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
                        <Input
                          id="new-password"
                          type={showPasswords.new ? "text" : "password"}
                          value={passwordForm.newPassword}
                          onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                          placeholder="Enter new password"
                          className="pl-10 pr-10"
                        />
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
                        <Input
                          id="confirm-password"
                          type={showPasswords.confirm ? "text" : "password"}
                          value={passwordForm.confirmPassword}
                          onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                          placeholder="Confirm new password"
                          className="pl-10 pr-10"
                        />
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

                    <Button
                      onClick={handlePasswordChange}
                      disabled={
                        isSaving ||
                        !passwordForm.currentPassword ||
                        !passwordForm.newPassword ||
                        !passwordForm.confirmPassword
                      }
                      className="w-full bg-primary hover:bg-primary/90"
                    >
                      {isSaving ? (
                        <div className="flex items-center">
                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                          Changing Password...
                        </div>
                      ) : (
                        <>
                          <Lock className="w-4 h-4 mr-2" />
                          Change Password
                        </>
                      )}
                    </Button>
                  </CardContent>
                </Card>

                {}
                <Card className="border-red-500/30">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-red-600">
                      <Trash2 className="w-4 h-4" />
                      Delete Account
                    </CardTitle>
                    <CardDescription>Permanently delete your account and all data</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Alert className="border-red-500/30 bg-red-500/10 mb-4">
                      <AlertTriangle className="h-4 w-4 text-red-600" />
                      <AlertDescription className="text-red-700 dark:text-red-300">
                        This action cannot be undone. All your expenses, budgets, and account data will be permanently
                        deleted.
                      </AlertDescription>
                    </Alert>

                    <Button
                      variant="destructive"
                      onClick={() => setShowDeleteDialog(true)}
                      className="w-full"
                      disabled={isSaving}
                    >
                      <Trash2 className="w-4 h-4 mr-2" />
                      Delete My Account
                    </Button>
                  </CardContent>
                </Card>
              </TabsContent>
            )}
          </Tabs>

          {}
          {message && (
            <Alert className={message.type === "success" ? "border-green-500/30 bg-green-500/10" : "border-red-500/30 bg-red-500/10"}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {message.type === "success" ? (
                    <CheckCircle className="h-4 w-4 text-green-600" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-red-600" />
                  )}
                  <AlertDescription className={message.type === "success" ? "text-green-700 dark:text-green-300" : "text-red-700 dark:text-red-300"}>
                    {message.text}
                  </AlertDescription>
                </div>
                <Button variant="ghost" size="sm" onClick={clearMessage}>
                  <X className="w-4 h-4" />
                </Button>
              </div>
            </Alert>
          )}
        </DialogContent>
      </Dialog>

      {}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="w-5 h-5" />
              Delete Account
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you absolutely sure you want to delete your account? This action cannot be undone and will permanently delete the following:
            </AlertDialogDescription>
            <div className="mt-2 text-sm text-muted-foreground">
              <ul className="list-disc list-inside space-y-1">
                <li>All your expense records</li>
                <li>Budget settings and goals</li>
                <li>Account preferences</li>
                <li>All personal data</li>
              </ul>
            </div>
            <div className="space-y-2 pt-2">
              <Label htmlFor="delete-password">Enter your password to confirm</Label>
              <Input id="delete-password" type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} autoComplete="current-password" />
            </div>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteAccount} disabled={!deletePassword} className="bg-red-600 hover:bg-red-700">
              Yes, Delete My Account
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
