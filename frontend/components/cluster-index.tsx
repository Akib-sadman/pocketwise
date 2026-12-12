"use client"

import { useRouter } from "next/navigation"
import type { LucideIcon } from "lucide-react"
import { CardContent } from "@/components/ui/card"
import { GlassCard } from "@/components/ui/glass-card"
import { AppShell } from "./app-shell"

export interface ClusterLink {
  href?: string
  onClick?: () => void
  label: string
  description: string
  icon: LucideIcon
  colorClass: string 
}







export interface ClusterSection {
  heading?: string
  links: ClusterLink[]
}

export function LinkGrid({ links }: { links: ClusterLink[] }) {
  const router = useRouter()
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {links.map((link) => {
        const Icon = link.icon
        return (
          <GlassCard
            key={link.href || link.label}
            interactive
            className="cursor-pointer"
            onClick={() => (link.onClick ? link.onClick() : link.href && router.push(link.href))}
          >
            <CardContent className="p-6">
              <div className="flex items-center space-x-3">
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${link.colorClass}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-semibold text-foreground">{link.label}</h3>
                  <p className="text-sm text-muted-foreground">{link.description}</p>
                </div>
              </div>
            </CardContent>
          </GlassCard>
        )
      })}
    </div>
  )
}

export function ClusterIndex({
  title,
  description,
  sections,
}: {
  title: string
  description: string
  sections: ClusterSection[]
}) {
  return (
    <AppShell>
      <div className="p-4 lg:p-6 space-y-6">
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-foreground">{title}</h2>
          <p className="hidden sm:block text-muted-foreground">{description}</p>
        </div>
        {sections.map((section, i) => (
          <div key={section.heading || i} className="space-y-3">
            {section.heading && <h3 className="text-sm font-medium text-muted-foreground">{section.heading}</h3>}
            <LinkGrid links={section.links} />
          </div>
        ))}
      </div>
    </AppShell>
  )
}
