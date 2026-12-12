import Link from "next/link"
import { ArrowLeft, Wallet } from "lucide-react"
import { GlassCard } from "@/components/ui/glass-card"

interface LegalPageLayoutProps {
  title: string
  lastUpdated: string
  children: React.ReactNode
}

export function LegalPageLayout({ title, lastUpdated, children }: LegalPageLayoutProps) {
  return (
    <main className="relative min-h-screen bg-background">
      {}
      <div className="app-ambient-bg" />

      <div className="relative z-[1] sticky top-0 bg-glass backdrop-blur-glass border-b border-glass-border">
        <div className="max-w-3xl mx-auto px-4 lg:px-6 h-14 flex items-center">
          <Link href="/" className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground w-fit transition-colors">
            <ArrowLeft className="w-4 h-4" />
            Back
          </Link>
        </div>
      </div>

      <div className="relative z-[1] max-w-3xl mx-auto px-4 lg:px-6 py-10 lg:py-14">
        <div className="flex items-center gap-2.5 mb-8">
          <div className="w-9 h-9 bg-primary text-primary-foreground rounded-round flex items-center justify-center shrink-0 shadow-lg shadow-brand-from/25">
            <Wallet className="w-5 h-5 text-white" />
          </div>
          <span className="font-semibold text-foreground">Pocketwise</span>
        </div>

        <h1 className="text-3xl lg:text-4xl font-bold tracking-tight text-foreground mb-3">{title}</h1>
        <span className="inline-block text-xs text-muted-foreground bg-muted px-3 py-1 mb-8">
          Last updated {lastUpdated}
        </span>

        <GlassCard className="p-6 lg:p-10">
          <div
            className="text-sm leading-relaxed text-foreground [&_section:not(:last-child)]:pb-6 [&_section:not(:last-child)]:mb-6 [&_section:not(:last-child)]:border-b [&_section:not(:last-child)]:border-glass-border [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-foreground [&_h2]:mb-2 [&_p]:text-muted-foreground [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1 [&_ul]:text-muted-foreground [&_li]:leading-relaxed [&_a]:text-brand-from [&_a]:hover:underline"
          >
            {children}
          </div>
        </GlassCard>
      </div>
    </main>
  )
}
