"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

export function RedirectToAi({ tab }: { tab: string }) {
  const router = useRouter()
  useEffect(() => {
    router.replace(`/ai?tab=${tab}`)
  }, [router, tab])
  return null
}
