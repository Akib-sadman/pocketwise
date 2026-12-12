"use client"

import { useEffect, useRef, useState } from "react"
import axios from "axios"
import { Plus, Send, Trash2, Bot, User, Wrench, MessageSquare, Check, X, Sparkles, CheckCircle2, PanelLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useAiChat, type AiConversation, type AiMessage, type TransactionProposal } from "@/contexts/ai-chat-context"
import { useAuth } from "@/contexts/auth-context"
import { getCurrencySymbol, formatMoney } from "@/lib/currency"
import { usePerformance } from "@/contexts/performance-context"
import { GlassCard } from "@/components/ui/glass-card"
import { cn } from "@/lib/utils"
import { API_BASE } from "@/lib/api-base"


















function findPendingProposal(message: AiMessage, allMessages: AiMessage[]): { toolCallId: string; proposal: TransactionProposal } | null {
  const call = message.toolCalls?.find((c) => c.function.name === "propose_transaction")
  if (!call) return null
  const result = allMessages.find((m) => m.role === "tool" && m.toolCallId === call.id)
  if (!result?.content) return null
  try {
    const parsed = JSON.parse(result.content)
    if (parsed.requiresConfirmation && parsed.proposal) return { toolCallId: call.id, proposal: parsed.proposal as TransactionProposal }
  } catch {
  }
  return null
}










type ToolResultViz =
  | { kind: "budget"; budgets: { category: string; spent: number; effectiveLimit: number; pct: number; isOverBudget: boolean }[] }
  | { kind: "cashflow"; months: { period: string; income: number; expenses: number; savings: number }[] }
  | { kind: "netWorth"; netWorth: number; totalAssets: number; totalLiabilities: number }
  | { kind: "bills"; count: number; bills: { id: string; name: string; amount: number; dueDay: number }[] }

const VISUALIZED_TOOLS = ["get_budget_status", "get_cashflow", "get_net_worth", "get_upcoming_bills"]

function findToolResultViz(message: AiMessage, allMessages: AiMessage[]): ToolResultViz | null {
  const call = message.toolCalls?.find((c) => VISUALIZED_TOOLS.includes(c.function.name))
  if (!call) return null
  const result = allMessages.find((m) => m.role === "tool" && m.toolCallId === call.id)
  if (!result?.content) return null
  try {
    const parsed = JSON.parse(result.content)
    switch (call.function.name) {
      case "get_budget_status":
        return Array.isArray(parsed.budgets) ? { kind: "budget", budgets: parsed.budgets } : null
      case "get_cashflow":
        return Array.isArray(parsed.months) ? { kind: "cashflow", months: parsed.months } : null
      case "get_net_worth":
        return typeof parsed.netWorth === "number"
          ? { kind: "netWorth", netWorth: parsed.netWorth, totalAssets: parsed.totalAssets, totalLiabilities: parsed.totalLiabilities }
          : null
      case "get_upcoming_bills":
        return Array.isArray(parsed.bills) ? { kind: "bills", count: parsed.count, bills: parsed.bills } : null
      default:
        return null
    }
  } catch {

    return null
  }
}




const SUGGESTED_PROMPTS = [
  "How much did I spend on food?",
  "Why did spending increase?",
  "Can I afford this?",
  "What bills are coming?",
  "How can I save?",
]

interface FinancialSnapshot {
  availableBalance: number
  monthExpenses: number
  upcomingBillsTotalCount: number
  upcomingBillsTotalAmount: number
}

export function AskAiTab() {
  const { state, refreshConversations, createConversation, getConversation, sendMessage, removeConversation, confirmTransaction } = useAiChat()
  const { state: authState } = useAuth()
  const currency = getCurrencySymbol(authState.user?.preferences?.currency)



  const { reducedMotion, performanceMode } = usePerformance()
  const skipEntranceMotion = reducedMotion || performanceMode

  const [activeId, setActiveId] = useState<string | null>(null)
  // Phones: the conversation list is a slide-over instead of a permanent column.
  const [showList, setShowList] = useState(false)
  const [activeConversation, setActiveConversation] = useState<AiConversation | null>(null)
  const [messages, setMessages] = useState<AiMessage[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [sendError, setSendError] = useState<string | null>(null)
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)




  const [proposalOutcomes, setProposalOutcomes] = useState<Map<string, "confirmed" | "cancelled">>(new Map())
  const [confirmingId, setConfirmingId] = useState<string | null>(null)




  const [snapshot, setSnapshot] = useState<FinancialSnapshot | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    refreshConversations()
    const base = API_BASE
    axios
      .get(`${base}/api/v1/dashboard/summary`, { withCredentials: true })
      .then((res) => setSnapshot(res.data.data))
      .catch(() => {
      })
  }, [refreshConversations])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })
  }, [messages, sending])

  const openConversation = async (conv: AiConversation) => {
    setShowList(false)
    setActiveId(conv.id)
    setActiveConversation(conv)
    setLoadError(null)
    setSendError(null)
    setProposalOutcomes(new Map())
    const result = await getConversation(conv.id)
    if (!result.success) return setLoadError(result.error || "Could not load this conversation.")
    setMessages(result.data?.messages || [])
  }

  const startNewConversation = async () => {
    setShowList(false)
    setLoadError(null)
    setProposalOutcomes(new Map())
    const result = await createConversation()
    if (!result.success || !result.data) return setLoadError(result.error || "Could not start a new conversation.")
    setActiveId(result.data.id)
    setActiveConversation(result.data)
    setMessages([])
  }

  const handleDelete = async (conv: AiConversation, e: React.MouseEvent) => {
    e.stopPropagation()
    await removeConversation(conv.id)
    if (activeId === conv.id) {
      setActiveId(null)
      setActiveConversation(null)
      setMessages([])
    }
  }



  const handleSend = async (textOverride?: string) => {
    const text = (textOverride ?? draft).trim()
    if (!text) return
    let convId = activeId
    let conv = activeConversation
    if (!convId) {
      const created = await createConversation()
      if (!created.success || !created.data) return setSendError(created.error || "Could not start a new conversation.")
      convId = created.data.id
      conv = created.data
      setActiveId(convId)
      setActiveConversation(conv)
    }

    setSendError(null)
    if (!textOverride) setDraft("")


    setMessages((prev) => [...prev, { id: `pending-${Date.now()}`, conversationId: convId!, role: "user", content: text, createdAt: new Date().toISOString() }])
    setSending(true)
    const result = await sendMessage(convId!, text)
    setSending(false)
    if (!result.success) return setSendError(result.error || "The assistant could not answer that.")

    const full = await getConversation(convId!)
    if (full.success) setMessages(full.data?.messages || [])
  }

  const handleSuggestedPrompt = (prompt: string) => {
    handleSend(prompt)
  }

  const handleConfirmProposal = async (toolCallId: string, proposal: TransactionProposal) => {
    if (!activeId) return
    setConfirmingId(toolCallId)
    const result = await confirmTransaction(activeId, proposal)
    setConfirmingId(null)
    if (!result.success) return setSendError(result.error || "Could not record this transaction.")
    setProposalOutcomes((prev) => new Map(prev).set(toolCallId, "confirmed"))
    const full = await getConversation(activeId)
    if (full.success) setMessages(full.data?.messages || [])
  }

  const handleCancelProposal = (toolCallId: string) => {
    setProposalOutcomes((prev) => new Map(prev).set(toolCallId, "cancelled"))
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }





  const visibleMessages = messages.filter((m) => m.role !== "tool")

  return (
    <div className="relative flex h-[calc(100dvh-15rem)] min-h-[420px] md:h-[calc(100vh-14rem)] md:min-h-[500px] border rounded-lg overflow-hidden">
      {showList && (
        <button
          type="button"
          aria-label="Close conversations"
          className="md:hidden absolute inset-0 z-10 bg-black/30"
          onClick={() => setShowList(false)}
        />
      )}
      <aside
        className={cn(
          "w-72 max-w-[85%] border-r flex flex-col shrink-0 bg-background",
          "absolute inset-y-0 left-0 z-20 transition-transform md:static md:translate-x-0 md:max-w-none",
          showList ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="p-3 border-b">
          <Button onClick={startNewConversation} className="w-full justify-start gap-2">
            <Plus className="w-4 h-4" />
            New conversation
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {state.conversations.length === 0 && (
            <p className="p-4 text-sm text-muted-foreground">No conversations yet. Ask about your spending, budgets, or bills.</p>
          )}
          {state.conversations.map((conv) => (
            <button
              key={conv.id}
              onClick={() => openConversation(conv)}
              className={`w-full text-left px-4 py-3 border-b hover:bg-muted transition-colors flex items-center justify-between gap-2 group ${
                activeId === conv.id ? "bg-muted" : ""
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquare className="w-4 h-4 shrink-0 text-muted-foreground" />
                <span className="text-sm truncate">{conv.title || "New conversation"}</span>
              </div>
              <Trash2
                className="w-4 h-4 md:w-3.5 md:h-3.5 text-muted-foreground md:opacity-0 md:group-hover:opacity-100 hover:text-red-600 shrink-0"
                onClick={(e) => handleDelete(conv, e)}
              />
            </button>
          ))}
        </div>
      </aside>

      <main className="flex-1 flex flex-col min-w-0">
        <div className="md:hidden flex items-center justify-between gap-2 border-b px-3 py-2">
          <Button variant="ghost" size="sm" onClick={() => setShowList(true)} className="gap-1.5 min-w-0">
            <PanelLeft className="w-4 h-4 shrink-0" />
            <span className="truncate">{activeConversation?.title || "Chats"}</span>
          </Button>
          <Button variant="outline" size="sm" onClick={startNewConversation} className="gap-1 shrink-0">
            <Plus className="w-4 h-4" />
            New
          </Button>
        </div>
        {loadError && (
          <Alert className="m-4 border-red-500/30 bg-red-500/10">
            <AlertDescription className="text-red-700 dark:text-red-300">{loadError}</AlertDescription>
          </Alert>
        )}

        {!activeId && !loadError && (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-4 sm:p-8 gap-4 sm:gap-6 overflow-y-auto">
            <div className="space-y-3">
              <Bot className="w-10 h-10 text-muted-foreground mx-auto" />
              <h2 className="text-lg font-semibold">AI Financial Assistant</h2>
              <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                Ask about your spending, budgets, upcoming bills, goals, or net worth. Every answer is grounded in your real data.
              </p>
            </div>

            {}
            {snapshot && (



              <div className="w-full max-w-sm grid grid-cols-2 gap-2 text-left">
                <GlassCard strong className="p-3">
                  <p className="text-xs text-muted-foreground">Balance</p>
                  <p className="text-sm font-semibold">
                    {formatMoney(snapshot.availableBalance, currency, { exact: true })}
                  </p>
                </GlassCard>
                <GlassCard strong className="p-3">
                  <p className="text-xs text-muted-foreground">Spent this month</p>
                  <p className="text-sm font-semibold">
                    {formatMoney(snapshot.monthExpenses, currency, { exact: true })}
                  </p>
                </GlassCard>
                <GlassCard strong className="p-3 col-span-2">
                  <p className="text-xs text-muted-foreground">Upcoming bills</p>
                  <p className="text-sm font-semibold">
                    {snapshot.upcomingBillsTotalCount === 0
                      ? "None due"
                      : `${snapshot.upcomingBillsTotalCount} due, ${formatMoney(snapshot.upcomingBillsTotalAmount, currency, { exact: true })} total`}
                  </p>
                </GlassCard>
              </div>
            )}

            {}
            <div className="w-full max-w-sm space-y-2">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Try asking</p>
              <div className="flex flex-wrap gap-2 justify-center">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => handleSuggestedPrompt(prompt)}
                    className="text-xs px-3 py-1.5 border hover:bg-muted transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeId && (
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
            {visibleMessages.map((m) => {
              const pending = m.role === "assistant" ? findPendingProposal(m, messages) : null
              const outcome = pending ? proposalOutcomes.get(pending.toolCallId) : undefined
              const toolViz = m.role === "assistant" ? findToolResultViz(m, messages) : null
              return (
                <div
                  key={m.id}
                  className={cn(`flex ${m.role === "user" ? "justify-end" : "justify-start"}`, !skipEntranceMotion && "animate-message-in")}
                >
                  <div className={`flex items-start gap-2 max-w-[92%] sm:max-w-[80%] ${m.role === "user" ? "flex-row-reverse" : ""}`}>
                    <div className={`w-7 h-7 flex items-center justify-center shrink-0 ${m.role === "user" ? "bg-primary/10" : "bg-muted"}`}>
                      {m.role === "user" ? <User className="w-4 h-4 text-primary" /> : <Bot className="w-4 h-4" />}
                    </div>
                    <div className="space-y-1">
                      {m.role === "assistant" && m.toolCalls && m.toolCalls.length > 0 && (
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Wrench className="w-3 h-3" />
                          Checked your data...
                        </div>
                      )}
                      {toolViz && (





                        <GlassCard strong className="p-3 text-sm space-y-2 max-w-sm">
                          {toolViz.kind === "budget" && (
                            <>
                              <p className="text-xs font-medium text-muted-foreground">Budget status</p>
                              {toolViz.budgets.slice(0, 4).map((b) => (
                                <div key={b.category} className="space-y-1">
                                  <div className="flex justify-between text-xs">
                                    <span className="capitalize">{b.category}</span>
                                    <span className={b.isOverBudget ? "text-red-600" : "text-muted-foreground"}>{b.pct}%</span>
                                  </div>
                                  <div className="h-1.5 bg-muted overflow-hidden">
                                    <div
                                      className={`h-full ${b.isOverBudget ? "bg-red-500" : "bg-primary"}`}
                                      style={{ width: `${Math.min(b.pct, 100)}%` }}
                                    />
                                  </div>
                                </div>
                              ))}
                            </>
                          )}
                          {toolViz.kind === "cashflow" && (
                            <>
                              <p className="text-xs font-medium text-muted-foreground">Cash flow</p>
                              {toolViz.months.slice(-3).map((month) => (
                                <div key={month.period} className="flex justify-between text-xs">
                                  <span>{month.period}</span>
                                  <span className={month.savings >= 0 ? "text-green-600" : "text-red-600"}>
                                    {formatMoney(month.savings, currency, { showPlus: true })}
                                  </span>
                                </div>
                              ))}
                            </>
                          )}
                          {toolViz.kind === "netWorth" && (
                            <>
                              <p className="text-xs font-medium text-muted-foreground">Net worth</p>
                              <p className="text-lg font-semibold">{formatMoney(toolViz.netWorth, currency)}</p>
                              <p className="text-xs text-muted-foreground">
                                Assets {formatMoney(toolViz.totalAssets, currency)} - Liabilities {formatMoney(toolViz.totalLiabilities, currency)}
                              </p>
                            </>
                          )}
                          {toolViz.kind === "bills" && (
                            <>
                              <p className="text-xs font-medium text-muted-foreground">Upcoming bills ({toolViz.count})</p>
                              {toolViz.bills.slice(0, 4).map((b) => (
                                <div key={b.id} className="flex justify-between text-xs">
                                  <span>{b.name}</span>
                                  <span>
                                    {formatMoney(b.amount, currency)} - day {b.dueDay}
                                  </span>
                                </div>
                              ))}
                            </>
                          )}
                        </GlassCard>
                      )}
                      {m.content && (
                        <div className={`rounded-lg px-3 py-2 text-sm whitespace-pre-wrap ${m.role === "user" ? "bg-primary text-white" : "bg-muted"}`}>
                          {m.content}
                        </div>
                      )}
                      {pending && !outcome && (
                        <div className="rounded-lg border border-primary/30 bg-primary/10 dark:bg-primary/10 p-3 space-y-2 text-sm">
                          {}
                          <div className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-primary dark:text-primary">
                            <Sparkles className="w-3.5 h-3.5" />
                            AI Recommendation
                          </div>
                          <p className="font-medium">
                            I recommend logging {pending.proposal.type === "income" ? "+" : ""}
                            {pending.proposal.amount} for {pending.proposal.vendor} ({pending.proposal.category}) on {pending.proposal.date}.
                          </p>
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              onClick={() => handleConfirmProposal(pending.toolCallId, pending.proposal)}
                              disabled={confirmingId === pending.toolCallId}
                              className="gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              {confirmingId === pending.toolCallId ? "Logging..." : "Log transaction"}
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => handleCancelProposal(pending.toolCallId)} className="gap-1">
                              <X className="w-3.5 h-3.5" />
                              Not now
                            </Button>
                          </div>
                        </div>
                      )}
                      {pending && outcome === "confirmed" && (
                        <div className="rounded-lg border border-green-500/30 bg-green-50 dark:bg-green-950/30 p-3 flex items-start gap-2 text-sm">
                          <CheckCircle2 className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />
                          <p>
                            Logged {pending.proposal.type === "income" ? "+" : ""}
                            {pending.proposal.amount} - {pending.proposal.vendor} ({pending.proposal.category}). See it under the AI cluster&apos;s Activity tab.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
            {sending && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 bg-muted flex items-center justify-center">
                    <Bot className="w-4 h-4" />
                  </div>
                  <div className="rounded-lg px-3 py-2 text-sm bg-muted text-muted-foreground">Thinking...</div>
                </div>
              </div>
            )}
          </div>
        )}

        {sendError && (
          <Alert className="mx-4 mb-2 border-red-500/30 bg-red-500/10">
            <AlertDescription className="text-red-700 dark:text-red-300">{sendError}</AlertDescription>
          </Alert>
        )}

        <div className="p-3 sm:p-4 border-t flex items-center gap-2">
          <Input
            className="text-base md:text-sm"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about your finances..."
            disabled={sending}
          />
          <Button onClick={() => handleSend()} disabled={sending || !draft.trim()} size="icon" aria-label="Send message">
            <Send className="w-4 h-4" />
          </Button>
        </div>
      </main>
    </div>
  )
}
