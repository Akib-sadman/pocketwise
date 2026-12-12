"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { User, Settings, LogOut } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useAuth } from "../contexts/auth-context"
import { useTranslation } from "../contexts/language-context"
import ProfileSettingsModal from "./profile-settings-modal"

export function UserMenu() {
  const router = useRouter()
  const { state, logout } = useAuth()
  const { t } = useTranslation()
  const [isProfileOpen, setIsProfileOpen] = useState(false)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="relative h-8 w-8">
            <Avatar className="h-8 w-8">
              <AvatarImage src={state.user?.avatar || "/placeholder.svg"} alt={state.user?.name} />
              <AvatarFallback>{state.user?.name?.charAt(0) || "U"}</AvatarFallback>
            </Avatar>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-56" align="end" forceMount>
          <DropdownMenuLabel className="font-normal">
            <div className="flex flex-col space-y-1">
              <p className="text-sm font-medium leading-none">{state.user?.name}</p>
              <p className="text-xs leading-none text-muted-foreground">{state.user?.email}</p>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setIsProfileOpen(true)}>
            <User className="mr-2 h-4 w-4" />
            <span>{t("header.profile")}</span>
          </DropdownMenuItem>
          <DropdownMenuItem className="max-lg:hidden" onClick={() => router.push("/settings")}>
            <Settings className="mr-2 h-4 w-4" />
            <span>{t("header.settings")}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={logout}>
            <LogOut className="mr-2 h-4 w-4" />
            <span>{t("header.logOut")}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ProfileSettingsModal open={isProfileOpen} onOpenChange={setIsProfileOpen} initialTab="profile" visibleTabs={["profile"]} />
    </>
  )
}
