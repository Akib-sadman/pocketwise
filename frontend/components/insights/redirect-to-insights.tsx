"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

export function RedirectToInsights({ tab }: { tab: string }) {
  const router = useRouter()
  useEffect(() => {
    router.replace(`/insights?tab=${tab}`)
  }, [router, tab])
  return null
}
