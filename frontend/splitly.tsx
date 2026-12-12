"use client"

import { AppShell } from "./components/app-shell"
import { SplitlyOverview } from "@/components/splitly/overview"
import Groups from "./groups"

export default function Splitly() {
  return (
    <AppShell>
      <div className="p-4 lg:p-6 space-y-8">
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-foreground">Splitly</h2>
          <p className="hidden sm:block text-muted-foreground">Split expenses with anyone - trips, apartments, friends, and more.</p>
        </div>
        <SplitlyOverview />
        <Groups />
      </div>
    </AppShell>
  )
}
