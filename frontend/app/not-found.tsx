import Link from "next/link"
import { Compass, Wallet } from "lucide-react"
import { Button } from "@/components/ui/button"
import { GlassCard } from "@/components/ui/glass-card"
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export default function NotFound() {
  return (
    <main className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-4">
          <div className="w-16 h-16 bg-primary rounded-2xl flex items-center justify-center mx-auto">
            <Wallet className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-foreground">Pocketwise</h1>
        </div>

        <GlassCard strong className="shadow-xl">
          <CardHeader className="space-y-1 pb-6">
            <CardTitle className="flex items-center justify-center gap-2 text-2xl font-semibold">
              <Compass className="w-5 h-5 text-muted-foreground" />
              Page Not Found
            </CardTitle>
            <CardDescription className="text-center">This page doesn&apos;t exist or may have moved.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild className="w-full bg-primary hover:bg-primary/90 text-white">
              <Link href="/">Go to Dashboard</Link>
            </Button>
          </CardContent>
        </GlassCard>
      </div>
    </main>
  )
}
