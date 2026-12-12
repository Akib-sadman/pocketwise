"use client"

import type React from "react"
import { useRouter, usePathname } from "next/navigation"
import { Wallet, BarChart3, Users, Split, Bot, ArrowLeftRight, ClipboardList } from "lucide-react"
import { cn } from "@/lib/utils"
import { useTranslation } from "../contexts/language-context"
import { useShowFamilyFeatures } from "@/lib/family-visibility"
import { WorkspaceSwitcher } from "./workspace-switcher"
import { pressScale } from "@/lib/motion"
import { usePerformance } from "@/contexts/performance-context"

export const navigationItems = [
  { path: "/", labelKey: "nav.home", icon: Wallet },
  { path: "/planning", labelKey: "nav.planning", icon: ClipboardList },
  { path: "/insights", labelKey: "nav.insights", icon: BarChart3 },
  { path: "/family-dashboard", labelKey: "nav.family", icon: Users },
  { path: "/ai", labelKey: "nav.ai", icon: Bot },
  { path: "/splitly", labelKey: "nav.splitly", icon: Split },
  { path: "/import-export", labelKey: "nav.importExport", icon: ArrowLeftRight },
]

export const clusterPrefixes: Record<string, string> = {
  "/accounts": "/insights", "/expense-history": "/insights", "/money": "/insights",
  "/budget-planning": "/planning", "/bills": "/planning", "/goals": "/planning",
  "/subscriptions": "/planning", "/debts": "/planning",
  "/analytics": "/insights", "/reports": "/insights",
  "/ai-assistant": "/ai", "/ai-insights": "/ai",
  "/groups": "/splitly",
}

function SidebarNavContent({ onNavigate, footer }: { onNavigate?: () => void; footer?: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const { t } = useTranslation()
  const showFamily = useShowFamilyFeatures()
  const activeNavPath = clusterPrefixes[pathname] || pathname
  const visibleNavItems = navigationItems.filter((item) => showFamily || item.path !== "/family-dashboard")

  const go = (path: string) => {
    router.push(path)
    onNavigate?.()
  }

  return (
    <div className="flex h-full flex-col">
      <button
        onClick={() => go("/")}
        className="flex items-center gap-3 px-4 py-4 text-left"
      >
        <div className="w-9 h-9 shrink-0 bg-primary text-primary-foreground rounded-round flex items-center justify-center shadow-lg shadow-brand-from/25">
          <Wallet className="w-5 h-5 text-white" />
        </div>
        <span className="text-lg font-semibold text-foreground">Pocketwise</span>
      </button>

      <div className="px-3 pb-3">
        <WorkspaceSwitcher />
      </div>

      <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
        {visibleNavItems.map((item) => {
          const Icon = item.icon
          const isActive = activeNavPath === item.path
          return (
            <button
              key={item.path}
              onClick={() => go(item.path)}
              className={cn(
                "w-full flex items-center gap-3 rounded-lg border-l-2 px-3 py-2.5 text-sm font-medium transition-colors",
                pressScale,
                isActive
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-transparent text-muted-foreground hover:bg-glass hover:text-foreground"
              )}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {t(item.labelKey)}
            </button>
          )
        })}
      </nav>
      {footer}
    </div>
  )
}

export function AppSidebar({ open }: { open: boolean }) {
  const { performanceMode } = usePerformance()
  return (
    <aside
      className={cn(
        "hidden lg:block shrink-0 sticky top-0 h-screen z-10 overflow-hidden transition-[width] duration-motion-slow ease-motion",
        open ? "lg:w-64" : "lg:w-0"
      )}
    >
      <div
        className={cn(
          "w-64 h-full flex flex-col border-r",
          performanceMode ? "bg-card border-border" : "bg-glass-strong backdrop-blur-glass border-glass-border"
        )}
      >
        <SidebarNavContent />
      </div>
    </aside>
  )
}
