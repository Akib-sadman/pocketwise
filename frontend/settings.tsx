"use client"

import { Suspense, type ComponentType } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ChevronRight, User, Palette, Sparkles, Scale, AlertTriangle, type LucideIcon } from "lucide-react"
import { AppShell } from "./components/app-shell"
import { ProfileTab } from "@/components/settings/profile-tab"
import { SecurityTab } from "@/components/settings/security-tab"
import { PreferencesTab } from "@/components/settings/preferences-tab"
import { FinanceTab } from "@/components/settings/finance-tab"
import { AiTab } from "@/components/settings/ai-tab"
import { NotificationsTab } from "@/components/settings/notifications-tab"
import { DangerZoneTab } from "@/components/settings/danger-zone-tab"
import { GlassCard } from "@/components/ui/glass-card"


















type SettingsSection = "profile" | "security" | "appearance" | "finance" | "ai" | "notifications" | "danger"

type SettingsItem = { key: SettingsSection; label: string } | { href: string; label: string }

interface SettingsGroup {
  label: string
  icon: LucideIcon
  items: SettingsItem[]
}

const GROUPS: SettingsGroup[] = [
  { label: "Account", icon: User, items: [{ key: "profile", label: "Profile" }, { key: "security", label: "Security" }] },
  {
    label: "Preferences",
    icon: Palette,
    items: [
      { key: "appearance", label: "Appearance" },
      { key: "finance", label: "Currency & Regions" },
      { key: "notifications", label: "Notifications" },
    ],
  },
  {
    label: "AI",
    icon: Sparkles,
    items: [
      { key: "ai", label: "AI & Privacy" },
    ],
  },
  {
    label: "Legal",
    icon: Scale,
    items: [
      { href: "/privacy", label: "Privacy Policy" },
      { href: "/terms", label: "Terms of Service" },
      { href: "/cookies", label: "Cookie Policy" },
    ],
  },
  { label: "Danger Zone", icon: AlertTriangle, items: [{ key: "danger", label: "Danger Zone" }] },
]

const SECTION_META: Record<SettingsSection, { title: string; description: string }> = {
  profile: { title: "Profile", description: "Your personal information." },
  security: { title: "Security", description: "Password, 2FA, sessions, and audit log." },
  appearance: { title: "Appearance", description: "Theme, motion, and language." },
  finance: { title: "Currency & Regions", description: "Currency, exchange rates, and region format." },
  ai: { title: "AI & Privacy", description: "AI features and conversation data." },
  notifications: { title: "Notifications", description: "Channels and alert preferences." },
  danger: { title: "Danger Zone", description: "Irreversible account actions." },
}

const SECTION_CONTENT: Record<SettingsSection, ComponentType> = {
  profile: ProfileTab,
  security: SecurityTab,
  appearance: PreferencesTab,
  finance: FinanceTab,
  ai: AiTab,
  notifications: NotificationsTab,
  danger: DangerZoneTab,
}

function SettingsBody() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const tabParam = searchParams.get("tab")
  const visibleSections = GROUPS.flatMap((g) => g.items.map((i) => ("key" in i ? i.key : undefined))).filter(Boolean) as readonly string[]
  const activeSection: SettingsSection = visibleSections.includes(tabParam || "") ? (tabParam as SettingsSection) : "profile"

  const setSection = (section: SettingsSection) => {
    router.replace(`/settings?tab=${section}`, { scroll: false })
  }

  const ActiveContent = SECTION_CONTENT[activeSection]
  const meta = SECTION_META[activeSection]

  return (
    <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-4 md:gap-8">
      {}
      <nav aria-label="Settings sections" className="md:hidden -mx-4 px-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {GROUPS.flatMap((g) => g.items).map((item) => {
          const isActive = "key" in item && item.key === activeSection
          return (
            <button
              key={item.label}
              onClick={() => ("href" in item ? router.push(item.href) : setSection(item.key))}
              aria-current={isActive ? "page" : undefined}
              className={`shrink-0 border px-3 py-1.5 text-sm transition-colors ${
                isActive ? "bg-primary/10 border-primary/40 font-medium" : "bg-card text-muted-foreground"
              }`}
            >
              {item.label}
            </button>
          )
        })}
      </nav>
      <GlassCard strong className="hidden md:block p-4">
        <nav className="space-y-6">
          {GROUPS.map((group) => {
            const GroupIcon = group.icon
            return (
              <div key={group.label} className="space-y-1">
                <div className="flex items-center gap-1.5 px-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  <GroupIcon className="w-3.5 h-3.5" />
                  {group.label}
                </div>
                {group.items.map((item) => {
                  const isActive = "key" in item && item.key === activeSection
                  return (
                    <button
                      key={item.label}
                      onClick={() => ("href" in item ? router.push(item.href) : setSection(item.key))}
                      className={`w-full flex items-center justify-between rounded-md px-3 py-2 text-sm text-left transition-colors ${
                        isActive ? "bg-primary/10 text-foreground font-medium ring-1 ring-primary/30" : "text-foreground hover:bg-muted"
                      }`}
                    >
                      {item.label}
                      <ChevronRight className={`w-4 h-4 ${isActive ? "opacity-70" : "opacity-40"}`} />
                    </button>
                  )
                })}
              </div>
            )
          })}
        </nav>
      </GlassCard>

      <div className="space-y-6 min-w-0">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-foreground">{meta.title}</h1>
          <p className="hidden sm:block text-sm text-muted-foreground">{meta.description}</p>
        </div>
        <ActiveContent />
      </div>
    </div>
  )
}

export default function Settings() {
  return (
    <AppShell hideNav>
      <div className="max-w-6xl mx-auto p-4 lg:p-6">
        <Suspense fallback={null}>
          <SettingsBody />
        </Suspense>
      </div>
    </AppShell>
  )
}
