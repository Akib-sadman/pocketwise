"use client"

import { useState } from "react"
import { useRouter, usePathname } from "next/navigation"
import { Wallet, BarChart3, ClipboardList, LayoutGrid, Settings } from "lucide-react"
import { cn } from "@/lib/utils"
import { useTranslation } from "../contexts/language-context"
import { useShowFamilyFeatures } from "@/lib/family-visibility"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { QuickAdd } from "./quick-add"
import { ThemeToggle } from "./theme-toggle"
import { clusterPrefixes, navigationItems } from "./app-sidebar"

const tabs = [
  { path: "/", labelKey: "nav.home", icon: Wallet },
  { path: "/insights", labelKey: "nav.insights", icon: BarChart3 },
  { path: "/planning", labelKey: "nav.planning", icon: ClipboardList },
]

const TAB_PATHS = new Set(tabs.map((t) => t.path))

// Phone-only tab bar: the most-used destinations plus a thumb-reachable Add
// button. Everything else opens as a small card above the "More" button.
export function MobileBottomNav() {
  const router = useRouter()
  const pathname = usePathname()
  const { t } = useTranslation()
  const showFamily = useShowFamilyFeatures()
  const [moreOpen, setMoreOpen] = useState(false)
  const activePath = clusterPrefixes[pathname] || pathname

  const moreItems = navigationItems.filter((item) => !TAB_PATHS.has(item.path) && (showFamily || item.path !== "/family-dashboard"))
  const moreActive = moreItems.some((item) => item.path === activePath)

  const go = (path: string) => {
    setMoreOpen(false)
    router.push(path)
  }

  const tab = (item: (typeof tabs)[number]) => {
    const Icon = item.icon
    const active = activePath === item.path
    return (
      <button
        key={item.path}
        type="button"
        onClick={() => router.push(item.path)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium",
          active ? "text-foreground" : "text-muted-foreground"
        )}
      >
        <Icon className={cn("h-5 w-5", active && "text-primary")} />
        {t(item.labelKey)}
      </button>
    )
  }

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 flex items-end border-t border-border bg-background pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {tab(tabs[0])}
      {tab(tabs[1])}
      <div className="flex flex-1 justify-center pb-1">
        <QuickAdd variant="fab" />
      </div>
      {tab(tabs[2])}
      <Popover open={moreOpen} onOpenChange={setMoreOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="More"
            aria-expanded={moreOpen}
            className={cn(
              "flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium",
              moreOpen || moreActive ? "text-foreground" : "text-muted-foreground"
            )}
          >
            <LayoutGrid className={cn("h-5 w-5", (moreOpen || moreActive) && "text-primary")} />
            More
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="end"
          sideOffset={14}
          collisionPadding={12}
          className="w-[min(18rem,calc(100vw-1.5rem))] rounded-round-lg border-transparent bg-card p-3 shadow-neu-raised dark:shadow-neu-raised-dark"
        >
          <div className="grid grid-cols-2 gap-2">
            {moreItems.map((item) => {
              const Icon = item.icon
              const active = item.path === activePath
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => go(item.path)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex flex-col items-start gap-2 rounded-round bg-card p-3 text-left text-sm font-medium text-foreground transition-shadow",
                    active
                      ? "shadow-neu-inset dark:shadow-neu-inset-dark"
                      : "shadow-neu-raised-sm dark:shadow-neu-raised-sm-dark"
                  )}
                >
                  <Icon className={cn("h-5 w-5", active ? "text-primary" : "text-muted-foreground")} />
                  {t(item.labelKey)}
                </button>
              )
            })}
          </div>
          <div className="mt-3 flex items-center justify-between border-t pt-3">
            <button
              type="button"
              onClick={() => go("/settings")}
              className="flex items-center gap-2 rounded-round px-2 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <Settings className="h-4 w-4" />
              Settings
            </button>
            <ThemeToggle />
          </div>
        </PopoverContent>
      </Popover>
    </nav>
  )
}
