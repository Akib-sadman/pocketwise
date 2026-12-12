"use client"

import { useRouter } from "next/navigation"
import { ArrowDownCircle, ArrowRight, Check, Landmark, PiggyBank, Target } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"

export interface SetupChecklistProps {
  hasTransaction: boolean
  hasAccount: boolean
  hasBudget: boolean
  hasGoal: boolean
  onAddTransaction: () => void
}

interface Step {
  key: string
  title: string
  hint: string
  done: boolean
  icon: LucideIcon
  action: () => void
  cta: string
}

/**
 * First-run checklist. Disappears on its own once every step is done, so
 * returning users never see it.
 */
export function SetupChecklist({ hasTransaction, hasAccount, hasBudget, hasGoal, onAddTransaction }: SetupChecklistProps) {
  const router = useRouter()
  const steps: Step[] = [
    { key: "transaction", title: "Add your first transaction", hint: "Log money going out or coming in.", done: hasTransaction, icon: ArrowDownCircle, action: onAddTransaction, cta: "Add" },
    { key: "account", title: "Add an account", hint: "Track a cash, bank or wallet balance.", done: hasAccount, icon: Landmark, action: () => router.push("/insights?tab=accounts"), cta: "Add" },
    { key: "budget", title: "Set a budget", hint: "Set monthly limits and get alerts before you overspend.", done: hasBudget, icon: PiggyBank, action: () => router.push("/planning?tab=budgets"), cta: "Set" },
    { key: "goal", title: "Add a savings goal", hint: "Save towards something and watch it fill.", done: hasGoal, icon: Target, action: () => router.push("/planning?tab=goals"), cta: "Add" },
  ]
  const doneCount = steps.filter((s) => s.done).length
  if (doneCount === steps.length) return null

  return (
    <Card className="border-dashed" data-testid="setup-checklist">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-lg">Get set up</CardTitle>
          <span className="text-xs font-medium text-muted-foreground tabular-nums">{doneCount} of {steps.length} done</span>
        </div>
        <CardDescription>A few quick steps and every screen starts filling in.</CardDescription>
        <Progress value={(doneCount / steps.length) * 100} className="h-1.5 mt-2" aria-label="Setup progress" />
      </CardHeader>
      <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {steps.map((step) => {
          const Icon = step.icon
          return (
            <div
              key={step.key}
              className={cn(
                "flex items-center gap-3 rounded-lg border p-3 transition-colors",
                step.done ? "bg-success/5 border-success/20" : "bg-card"
              )}
            >
              <span
                className={cn(
                  "w-8 h-8 flex items-center justify-center shrink-0",
                  step.done ? "bg-success text-white" : "bg-muted text-muted-foreground"
                )}
              >
                {step.done ? <Check className="w-4 h-4" aria-hidden /> : <Icon className="w-4 h-4" aria-hidden />}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm font-medium", step.done && "text-muted-foreground line-through")}>{step.title}</p>
                {!step.done && <p className="text-xs text-muted-foreground">{step.hint}</p>}
              </div>
              {step.done ? (
                <span className="sr-only">Done</span>
              ) : (
                <Button size="sm" variant="ghost" onClick={step.action} aria-label={`${step.title}`}>
                  {step.cta}
                  <ArrowRight className="w-3.5 h-3.5 ml-1" />
                </Button>
              )}
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
