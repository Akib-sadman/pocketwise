"use client"

import { Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { AppShell } from "./components/app-shell"
import { AskAiTab } from "@/components/ai/ask-ai-tab"
import { AlertsTab } from "@/components/ai/alerts-tab"
import { AuditTrailTab } from "@/components/ai/audit-trail-tab"

const TABS = ["ask", "alerts", "activity"] as const
type AiTab = (typeof TABS)[number]

function AiTabs() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const tabParam = searchParams.get("tab")
  const activeTab: AiTab = (TABS as readonly string[]).includes(tabParam || "") ? (tabParam as AiTab) : "ask"

  const setTab = (tab: string) => {
    router.replace(`/ai?tab=${tab}`, { scroll: false })
  }

  return (
    <Tabs value={activeTab} onValueChange={setTab} className="space-y-6">
      <TabsList>
        <TabsTrigger value="ask">Ask AI</TabsTrigger>
        <TabsTrigger value="alerts">AI Alerts</TabsTrigger>
        <TabsTrigger value="activity">Activity</TabsTrigger>
      </TabsList>

      <TabsContent value="ask">
        <AskAiTab />
      </TabsContent>

      <TabsContent value="alerts">
        <AlertsTab />
      </TabsContent>

      <TabsContent value="activity">
        <AuditTrailTab />
      </TabsContent>
    </Tabs>
  )
}

export default function Ai() {
  return (
    <AppShell>
      <div className="p-4 lg:p-6 space-y-6">
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-foreground">AI</h2>
          <p className="hidden sm:block text-muted-foreground">Ask about your finances, or review proactive alerts.</p>
        </div>
        {}
        <Suspense fallback={null}>
          <AiTabs />
        </Suspense>
      </div>
    </AppShell>
  )
}
