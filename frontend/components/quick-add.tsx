"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Plus, ArrowDownCircle, ArrowUpCircle, ArrowLeftRight, ScanLine, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import AddExpenseModal from "../add-expense-modal"
import type { TransactionType } from "../contexts/expense-context"

const ENTRY_TYPES: { type: TransactionType; label: string; hint: string; icon: typeof Plus; color: string }[] = [
  { type: "expense", label: "Expense", hint: "Money you spent", icon: ArrowDownCircle, color: "text-rose-500" },
  { type: "income", label: "Income", hint: "Salary, e-transfers, money received", icon: ArrowUpCircle, color: "text-emerald-500" },
  { type: "transfer", label: "Transfer", hint: "Between your own accounts", icon: ArrowLeftRight, color: "text-blue-500" },
  { type: "refund", label: "Refund", hint: "Money returned for a purchase", icon: Undo2, color: "text-amber-500" },
]

// "header" is the labelled button in the top bar; "fab" is the round button
// in the centre of the mobile bottom nav.
export function QuickAdd({ variant = "header" }: { variant?: "header" | "fab" }) {
  const router = useRouter()
  const [modalOpen, setModalOpen] = useState(false)
  const [modalType, setModalType] = useState<TransactionType>("expense")

  const openModal = (type: TransactionType) => {
    setModalType(type)
    setModalOpen(true)
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          {variant === "fab" ? (
            <button
              type="button"
              aria-label="Add transaction"
              className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground text-white shadow-lg shadow-brand-from/30 ring-4 ring-background active:scale-95 transition-transform"
            >
              <Plus className="h-7 w-7" />
            </button>
          ) : (
            <Button className="bg-primary text-primary-foreground hover:opacity-90">
              <Plus className="w-4 h-4 mr-2" />
              Add transaction
            </Button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align={variant === "fab" ? "center" : "end"}
          side={variant === "fab" ? "top" : "bottom"}
          sideOffset={8}
          className="w-64"
        >
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">What do you want to add?</DropdownMenuLabel>
          {ENTRY_TYPES.map(({ type, label, hint, icon: Icon, color }) => (
            <DropdownMenuItem key={type} onClick={() => openModal(type)} className="py-2" aria-label={label}>
              <Icon className={cn("mr-2 h-5 w-5 shrink-0", color)} />
              <div className="flex flex-col">
                <span className="font-medium">{label}</span>
                <span className="text-xs text-muted-foreground">{hint}</span>
              </div>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => router.push("/receipt-review")} aria-label="Scan Receipt">
            <ScanLine className="mr-2 h-4 w-4" />
            <span>Scan Receipt</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AddExpenseModal open={modalOpen} onOpenChange={setModalOpen} defaultType={modalType} />
    </>
  )
}
