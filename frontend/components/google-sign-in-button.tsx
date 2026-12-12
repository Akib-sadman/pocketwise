"use client"

import { useEffect, useRef, useState } from "react"
import Script from "next/script"
import { useTheme } from "../contexts/theme-context"

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID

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
