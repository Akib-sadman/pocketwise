"use client"

import type React from "react"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeft, PanelLeftClose, PanelLeftOpen, Wallet } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AppSidebar } from "./app-sidebar"
import { QuickAdd } from "./quick-add"
import { ThemeToggle } from "./theme-toggle"
import { NotificationsMenu } from "./notifications-menu"
import { UserMenu } from "./user-menu"
import { OfflineBanner } from "./offline-banner"
import { MobileBottomNav } from "./mobile-bottom-nav"
import { usePerformance } from "@/contexts/performance-context"
import { useMediaQuery } from "@/hooks/use-media-query"
import { cn } from "@/lib/utils"

const DESKTOP_QUERY = "(min-width: 1024px)"

export function AppShell({ children, topBarExtra, hideNav }: { children: React.ReactNode; topBarExtra?: React.ReactNode; hideNav?: boolean }) {
  const router = useRouter()
  const { performanceMode } = usePerformance()
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const isDesktop = useMediaQuery(DESKTOP_QUERY)
  const navIsOpen = sidebarOpen
  const toggleNav = () => setSidebarOpen((v) => !v)

  return (
    <div className="relative min-h-screen flex bg-background">
      {}
      <div className="app-ambient-bg" />

      {!hideNav && <AppSidebar open={sidebarOpen} />}

      <div className="relative z-[1] flex-1 flex flex-col min-w-0">
        <header
          className={cn(
            "sticky top-0 z-10 flex h-14 items-center justify-between gap-3 border-b px-4 lg:px-6",
            performanceMode ? "bg-background border-border" : "bg-glass backdrop-blur-glass border-glass-border"
          )}
        >
          <div className="flex items-center gap-3">
            {hideNav ? (
              <Button variant="outline" onClick={() => router.push("/")} aria-label="Back to dashboard">
                <ArrowLeft className="w-5 h-5" />
                <span className="hidden sm:inline ml-1.5">Back</span>
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="icon"
                  className="hidden lg:inline-flex"
                  onClick={toggleNav}
                  aria-label={navIsOpen ? "Close sidebar" : "Open sidebar"}
                >
                  {navIsOpen ? <PanelLeftClose className="w-5 h-5" /> : <PanelLeftOpen className="w-5 h-5" />}
                </Button>
                {}
                <button onClick={() => router.push("/")} className="flex lg:hidden items-center gap-2" aria-label="Go to home">
                  <div className="w-7 h-7 bg-primary text-primary-foreground rounded-round flex items-center justify-center">
                    <Wallet className="w-4 h-4 text-white" />
                  </div>
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {topBarExtra}
            {!hideNav && (
              <>
                {}
                <Button
                  variant="outline"
                  className="hidden lg:inline-flex"
                  onClick={() => router.push("/receipt-review")}
                  aria-label="Scan receipt"
                >
                  <span className="text-base" aria-hidden="true">
                    🧾
                  </span>
                  <span className="hidden sm:inline ml-1.5">Scan Receipt</span>
                </Button>
                <div className="hidden lg:block">
                  <QuickAdd />
                </div>
              </>
            )}
            <div className={cn(!hideNav && "hidden lg:block")}>
              <ThemeToggle />
            </div>
            <NotificationsMenu />
            <UserMenu />
          </div>
        </header>

        <OfflineBanner />

        <main className={cn("page-enter flex-1", !hideNav && "pb-24 lg:pb-0")}>{children}</main>
      </div>

      {!hideNav && !isDesktop && <MobileBottomNav />}
    </div>
  )
}
