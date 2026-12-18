"use client"

import { useEffect, useRef, useState } from "react"
import Script from "next/script"
import { useTheme } from "../contexts/theme-context"

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID
export const GOOGLE_SIGN_IN_CONFIGURED = !!CLIENT_ID

// Google's multicolour "G", for the placeholder button shown before a client ID is configured.
export function GoogleLogo({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

declare global {
  interface Window {
    google?: any
  }
}

export default function GoogleSignInButton({
  onCredential,
  disabled,
}: {
  onCredential: (credential: string) => void
  disabled?: boolean
}) {
  const holder = useRef<HTMLDivElement>(null)
  const callback = useRef(onCredential)
  callback.current = onCredential
  const { resolvedTheme } = useTheme()
  const [ready, setReady] = useState(typeof window !== "undefined" && !!window.google?.accounts?.id)

  useEffect(() => {
    if (!CLIENT_ID || !ready || !holder.current) return
    window.google.accounts.id.initialize({
      client_id: CLIENT_ID,
      callback: (r: { credential: string }) => callback.current(r.credential),
    })
    holder.current.innerHTML = ""
    window.google.accounts.id.renderButton(holder.current, {
      type: "standard",
      theme: resolvedTheme === "dark" ? "filled_black" : "outline",
      shape: "pill",
      size: "large",
      text: "continue_with",
      width: Math.min(holder.current.clientWidth || 320, 400),
    })
  }, [ready, resolvedTheme])

  if (!CLIENT_ID) return null

  return (
    <>
      <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onReady={() => setReady(true)} />
      <div
        ref={holder}
        className={`flex min-h-[44px] justify-center ${disabled ? "pointer-events-none opacity-60" : ""}`}
        aria-label="Continue with Google"
      />
    </>
  )
}
