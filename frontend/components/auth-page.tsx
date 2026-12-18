"use client"

import type React from "react"

import { useState } from "react"
import Link from "next/link"
import { Eye, EyeOff, Mail, Lock, User, Wallet, Sun, Moon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import GoogleSignInButton, { GOOGLE_SIGN_IN_CONFIGURED, GoogleLogo } from "./google-sign-in-button"
import { useAuth, SERVER_UNREACHABLE_MESSAGE } from "../contexts/auth-context"
import { useTheme } from "../contexts/theme-context"
import {
  NEU_BG,
  NEU_RAISED,
  NEU_RAISED_SM,
  NEU_RAISED_ACCENT,
  NEU_INSET,
  NEU_TEXT_HEADING,
  NEU_TEXT_MUTED,
  NEU_TEXT_HEADING_HOVER,
  NEU_PLACEHOLDER,
  NEU_BG_HOVER,
  NEU_ACCENT_TEXT,
  NEU_ACCENT_TEXT_HOVER,
} from "@/lib/neumorphic-auth-theme"

// Created by the local API on its first start (see backend/scripts/lib/sample-user.js).
const SAMPLE_PROFILE_EMAIL = "akib@example.com"
const SAMPLE_PROFILE_PASSWORD = "pocketwise123"

export default function AuthPage() {
  const [isLogin, setIsLogin] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [formData, setFormData] = useState({
    email: "",
    password: "",
    name: "",
    confirmPassword: "",
  })
  const [error, setError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  // Set once the password (or Google) step succeeded for an account that has two-factor authentication on.
  const [challenge, setChallenge] = useState<string | null>(null)
  const [code, setCode] = useState("")

  const { login, register, loginGoogle, verifyTwoFactor } = useAuth() as any
  const { resolvedTheme, setTheme } = useTheme()

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    })
    setError("")
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setIsLoading(true)

    try {
      if (!formData.email.trim()) {
        setError("Email is required")
        setIsLoading(false)
        return
      }

      if (!formData.password.trim()) {
        setError("Password is required")
        setIsLoading(false)
        return
      }

      if (isLogin) {
        const result = await login(formData.email, formData.password)
        if (result.twoFactorChallenge) {
          setChallenge(result.twoFactorChallenge)
        } else if (!result.success) {
          setError(result.error || "Login failed")
        }
      } else {
        if (formData.password !== formData.confirmPassword) {
          setError("Passwords do not match")
          setIsLoading(false)
          return
        }
        if (formData.password.length < 8) {
          setError("Password must be at least 8 characters")
          setIsLoading(false)
          return
        }
        if (!formData.name.trim()) {
          setError("Name is required")
          setIsLoading(false)
          return
        }

        const result = await register(formData.email, formData.password, formData.name)
        if (!result.success) {
          setError(result.error || "Registration failed")
        }
      }
    } catch (err) {
      setError("An unexpected error occurred")
    } finally {
      setIsLoading(false)
    }
  }

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!challenge) return
    setError("")
    setIsLoading(true)
    try {
      const result = await verifyTwoFactor(challenge, code.trim())
      if (!result.success) setError(result.error || "Invalid code")
    } finally {
      setIsLoading(false)
    }
  }

  const cancelVerify = () => {
    setChallenge(null)
    setCode("")
    setError("")
  }

  const toggleMode = () => {
    setIsLogin(!isLogin)
    setError("")
    setFormData({
      email: "",
      password: "",
      name: "",
      confirmPassword: "",
    })
  }

  return (
    <main className={`min-h-screen ${NEU_BG} flex items-center justify-center p-4`}>
      {}
      <button
        type="button"
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        aria-label={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        className={`fixed top-6 right-6 w-11 h-11 rounded-full ${NEU_BG} ${NEU_RAISED_SM} flex items-center justify-center ${NEU_TEXT_MUTED} ${NEU_TEXT_HEADING_HOVER} active:shadow-[inset_3px_3px_6px_rgba(163,177,198,0.5),inset_-3px_-3px_6px_rgba(255,255,255,0.7)]`}
      >
        {resolvedTheme === "dark" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
      </button>

      <div className={`w-full max-w-md rounded-round-lg ${NEU_BG} ${NEU_RAISED} p-8 sm:p-10`}>
        {}
        <div className="text-center space-y-4 mb-8">
          <div
            className={`w-16 h-16 rounded-round bg-primary text-primary-foreground ${NEU_RAISED_ACCENT} flex items-center justify-center mx-auto`}
          >
            <Wallet className="w-7 h-7 text-white" />
          </div>
          <div>
            <h1 className={`text-2xl font-bold ${NEU_TEXT_HEADING}`}>{challenge ? "Two-factor authentication" : isLogin ? "Welcome back" : "Create account"}</h1>
            <p className={`${NEU_TEXT_MUTED} mt-1 text-sm`}>
              {challenge
                ? "Enter the 6-digit code from your authenticator app, or a recovery code"
                : isLogin
                  ? "Please sign in to continue"
                  : "Fill in your information to register"}
            </p>
          </div>
        </div>

        {challenge ? (
          <form onSubmit={handleVerify} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="twoFactorCode" className={NEU_TEXT_HEADING}>
                Authentication code
              </Label>
              <Input
                id="twoFactorCode"
                name="twoFactorCode"
                inputMode="text"
                autoComplete="one-time-code"
                autoFocus
                placeholder="123456"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value)
                  setError("")
                }}
                className={`h-12 rounded-round border-0 ${NEU_BG} ${NEU_INSET} ${NEU_TEXT_HEADING} ${NEU_PLACEHOLDER} focus-visible:ring-0 focus-visible:ring-offset-0`}
                required
              />
            </div>
            {error && (
              <Alert className="border-destructive/50 bg-destructive/10">
                <AlertDescription className="text-destructive">{error}</AlertDescription>
              </Alert>
            )}
            <Button
              type="submit"
              variant="ghost"
              className={`w-full h-12 rounded-round border-0 bg-primary text-primary-foreground hover:bg-transparent hover:brightness-105 ${NEU_RAISED_ACCENT} text-white`}
              disabled={isLoading || !code.trim()}
            >
              {isLoading ? "Verifying..." : "Verify"}
            </Button>
            <button type="button" onClick={cancelVerify} className={`w-full text-sm font-medium ${NEU_ACCENT_TEXT} ${NEU_ACCENT_TEXT_HOVER} hover:underline`}>
              Back to sign in
            </button>
          </form>
        ) : (
          <>
        <form onSubmit={handleSubmit} className="space-y-5">
          {}
          {!isLogin && (
            <div className="space-y-2">
              <Label htmlFor="name" className={NEU_TEXT_HEADING}>
                Full Name
              </Label>
              <div className="relative">
                <User className={`absolute left-4 top-1/2 -translate-y-1/2 ${NEU_TEXT_MUTED} w-4 h-4`} />
                <Input
                  id="name"
                  name="name"
                  type="text"
                  placeholder="Enter your full name"
                  value={formData.name}
                  onChange={handleInputChange}
                  className={`pl-11 h-12 rounded-round border-0 ${NEU_BG} ${NEU_INSET} ${NEU_TEXT_HEADING} ${NEU_PLACEHOLDER} focus-visible:ring-0 focus-visible:ring-offset-0`}
                  autoComplete="name"
                  required={!isLogin}
                />
              </div>
            </div>
          )}

          {}
          <div className="space-y-2">
            <Label htmlFor="email" className={NEU_TEXT_HEADING}>
              Email
            </Label>
            <div className="relative">
              <Mail className={`absolute left-4 top-1/2 -translate-y-1/2 ${NEU_TEXT_MUTED} w-4 h-4`} />
              <Input
                id="email"
                name="email"
                type="email"
                placeholder="Email address"
                value={formData.email}
                onChange={handleInputChange}
                className={`pl-11 h-12 rounded-round border-0 ${NEU_BG} ${NEU_INSET} ${NEU_TEXT_HEADING} ${NEU_PLACEHOLDER} focus-visible:ring-0 focus-visible:ring-offset-0`}
                autoComplete="email"
                required
              />
            </div>
          </div>

          {}
          <div className="space-y-2">
            <Label htmlFor="password" className={NEU_TEXT_HEADING}>
              Password
            </Label>
            <div className="relative">
              <Lock className={`absolute left-4 top-1/2 -translate-y-1/2 ${NEU_TEXT_MUTED} w-4 h-4`} />
              <Input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                placeholder="Password"
                value={formData.password}
                onChange={handleInputChange}
                className={`pl-11 pr-11 h-12 rounded-round border-0 ${NEU_BG} ${NEU_INSET} ${NEU_TEXT_HEADING} ${NEU_PLACEHOLDER} focus-visible:ring-0 focus-visible:ring-offset-0`}
                autoComplete={isLogin ? "current-password" : "new-password"}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 ${NEU_BG} ${NEU_RAISED_SM} flex items-center justify-center ${NEU_TEXT_MUTED} ${NEU_TEXT_HEADING_HOVER} active:shadow-[inset_2px_2px_4px_rgba(163,177,198,0.5),inset_-2px_-2px_4px_rgba(255,255,255,0.7)]`}
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            {}
            {isLogin && (
              <div className="text-right">
                <Link
                  href="/forgot-password"
                  className={`text-xs font-medium ${NEU_ACCENT_TEXT} ${NEU_ACCENT_TEXT_HOVER} transition-colors`}
                >
                  Forgot password?
                </Link>
              </div>
            )}
          </div>

          {}
          {!isLogin && (
            <div className="space-y-2">
              <Label htmlFor="confirmPassword" className={NEU_TEXT_HEADING}>
                Confirm Password
              </Label>
              <div className="relative">
                <Lock className={`absolute left-4 top-1/2 -translate-y-1/2 ${NEU_TEXT_MUTED} w-4 h-4`} />
                <Input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showPassword ? "text" : "password"}
                  placeholder="Confirm your password"
                  value={formData.confirmPassword}
                  onChange={handleInputChange}
                  className={`pl-11 h-12 rounded-round border-0 ${NEU_BG} ${NEU_INSET} ${NEU_TEXT_HEADING} ${NEU_PLACEHOLDER} focus-visible:ring-0 focus-visible:ring-offset-0`}
                  autoComplete="new-password"
                  required={!isLogin}
                />
              </div>
            </div>
          )}

          {}
          {error && (
            <Alert className="border-destructive/50 bg-destructive/10">
              <AlertDescription className="text-destructive">{error}</AlertDescription>
            </Alert>
          )}

          {}
          <Button
            type="submit"
            variant="ghost"
            className={`w-full h-12 rounded-round border-0 bg-primary text-primary-foreground hover:bg-transparent hover:brightness-105 ${NEU_RAISED_ACCENT} text-white hover:text-white font-semibold active:shadow-[inset_3px_3px_6px_rgba(88,28,135,0.35),inset_-3px_-3px_6px_rgba(255,255,255,0.15)]`}
            disabled={isLoading}
          >
            {isLoading ? (
              <div className="flex items-center justify-center">
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                {isLogin ? "Signing In..." : "Creating Account..."}
              </div>
            ) : (
              <>{isLogin ? "Sign In" : "Create Account"}</>
            )}
          </Button>
        </form>

        <div className="mt-5 space-y-4">
          <div className={`flex items-center gap-3 text-xs ${NEU_TEXT_MUTED}`}>
            <span className="h-px flex-1 bg-current opacity-20" />
            or
            <span className="h-px flex-1 bg-current opacity-20" />
          </div>
          {/* Without NEXT_PUBLIC_GOOGLE_CLIENT_ID, Google's own button cannot load, so a look-alike explains instead. */}
          {!GOOGLE_SIGN_IN_CONFIGURED ? (
            <Button
              type="button"
              variant="ghost"
              className={`w-full h-12 rounded-round border-0 gap-3 ${NEU_BG} ${NEU_BG_HOVER} ${NEU_RAISED} ${NEU_TEXT_HEADING} font-medium`}
              disabled={isLoading}
              onClick={() => setError("Google sign-in isn't available yet. Please use your email and password for now.")}
            >
              <GoogleLogo />
              {isLogin ? "Continue with Google" : "Sign up with Google"}
            </Button>
          ) : (
            <GoogleSignInButton
              disabled={isLoading}
              onCredential={async (credential) => {
                setIsLoading(true)
                setError("")
                try {
                  const res = await loginGoogle(credential)
                  if (res.twoFactorChallenge) setChallenge(res.twoFactorChallenge)
                  else if (!res.success) setError(res.error)
                } finally {
                  setIsLoading(false)
                }
              }}
            />
          )}
        </div>

        <div className="mt-4">
          <Button
            type="button"
            variant="ghost"
            className={`w-full h-11 rounded-round border-0 ${NEU_BG} ${NEU_BG_HOVER} ${NEU_INSET} ${NEU_TEXT_MUTED} font-medium ${NEU_TEXT_HEADING_HOVER}`}
            disabled={isLoading}
            onClick={async () => {
              setIsLoading(true)
              setError("")
              try {
                const res = await login(SAMPLE_PROFILE_EMAIL, SAMPLE_PROFILE_PASSWORD)
                if (res.twoFactorChallenge) setChallenge(res.twoFactorChallenge)
                else if (!res.success)
                  setError(
                    res.error === SERVER_UNREACHABLE_MESSAGE
                      ? res.error
                      : "The sample profile is not set up. Restart the app with npm run app to create it."
                  )
              } finally {
                setIsLoading(false)
              }
            }}
          >
            Demo profile
          </Button>
          <p className={`mt-2 text-xs text-center ${NEU_TEXT_MUTED}`}>
            Opens a ready-made profile with three months of sample data.
          </p>
        </div>

        <div className="mt-6 text-center">
          <p className={`text-sm ${NEU_TEXT_MUTED}`}>
            {isLogin ? "Don't have an account?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={toggleMode}
              className={`font-semibold ${NEU_ACCENT_TEXT} ${NEU_ACCENT_TEXT_HOVER} hover:underline`}
            >
              {isLogin ? "Sign up" : "Sign in"}
            </button>
          </p>
        </div>
          </>
        )}
      </div>
    </main>
  )
}
