"use client"

import { WifiOff } from "lucide-react"
import { useOnlineStatus } from "@/hooks/use-online-status"

export function OfflineBanner() {
  const isOnline = useOnlineStatus()

  if (isOnline) return null

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-amber-500/10 text-amber-700 dark:text-amber-300 border-b border-amber-500/30 px-4 py-2 text-sm"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      You&apos;re offline. Changes won&apos;t save until you&apos;re back online.
    </div>
  )
}
