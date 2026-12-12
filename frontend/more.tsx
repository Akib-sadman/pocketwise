"use client"

import { Receipt, ArrowLeftRight, ClipboardList, Split, Users, Bot, Settings } from "lucide-react"
import { ClusterIndex } from "./components/cluster-index"

export default function More() {
  return (
    <ClusterIndex
      title="More"
      description="Everything else, in one place."
      sections={[
        {
          heading: "Manage",
          links: [
            { href: "/planning", label: "Planning", description: "Budgets, bills, goals, subscriptions and debts", icon: ClipboardList, colorClass: "bg-primary/15 text-primary" },
            { href: "/splitly", label: "Splitly", description: "Split expenses with friends, trips and roommates", icon: Split, colorClass: "bg-teal-500/15 text-teal-500" },
            { href: "/family-dashboard", label: "Family", description: "Shared household finances", icon: Users, colorClass: "bg-muted text-muted-foreground" },
            { href: "/ai", label: "AI", description: "Ask questions and review alerts", icon: Bot, colorClass: "bg-blue-500/15 text-blue-500" },
          ],
        },
        {
          heading: "Documents",
          links: [
            { href: "/receipt-review", label: "Receipts & Documents", description: "Upload and process receipts with AI", icon: Receipt, colorClass: "bg-orange-500/15 text-orange-500" },
          ],
        },
        {
          heading: "Data & account",
          links: [
            { href: "/import-export", label: "Import / Export", description: "CSV, XLSX, and PDF", icon: ArrowLeftRight, colorClass: "bg-blue-500/15 text-blue-500" },
            { href: "/settings", label: "Settings", description: "Profile, security, currency and notifications", icon: Settings, colorClass: "bg-muted text-muted-foreground" },
          ],
        },
      ]}
    />
  )
}
