"use client"

import { useRouter, usePathname } from "next/navigation"
import { Building2, Check, ChevronDown, Plus, User } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useHousehold } from "../contexts/household-context"

export function WorkspaceSwitcher() {
  const router = useRouter()
  const pathname = usePathname()
  const { state, selectHousehold } = useHousehold()

  const current = state.households.find((h) => h.id === state.currentHouseholdId) || null

  const handleSelect = (id: string | null) => {
    if (id) {
      selectHousehold(id)
      if (pathname !== "/family-dashboard") router.push("/family-dashboard")
      return
    }
    selectHousehold(null)
    if (pathname === "/family-dashboard") router.push("/")
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="flex items-center gap-2 max-w-[180px]">
          {current ? <Building2 className="h-4 w-4 shrink-0" /> : <User className="h-4 w-4 shrink-0" />}
          <span className="truncate">{current ? current.name : "Personal"}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Workspace</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => handleSelect(null)}>
          <User className="mr-2 h-4 w-4" />
          <span className="flex-1">Personal</span>
          {!current && <Check className="h-4 w-4" />}
        </DropdownMenuItem>
        {state.households.map((household) => (
          <DropdownMenuItem key={household.id} onClick={() => handleSelect(household.id)}>
            <Building2 className="mr-2 h-4 w-4" />
            <span className="flex-1 truncate">{household.name}</span>
            {current?.id === household.id && <Check className="h-4 w-4" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push("/family-dashboard")}>
          <Plus className="mr-2 h-4 w-4" />
          <span>Create or join a household</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
