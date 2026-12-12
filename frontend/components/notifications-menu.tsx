"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Bell, BarChart3, Calendar, Clock, AlertCircle, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useTranslation } from "../contexts/language-context"
import { API_BASE } from "@/lib/api-base"
import { useToast } from "@/hooks/use-toast"

// Where a notification should take the user. Newer notifications carry an explicit
// link; older ones are matched by what they say.
function notificationHref(n: { link?: string; title?: string; type?: string }): string | null {
  if (n.link) return n.link
  const title = (n.title || "").toLowerCase()
  if (/budget/.test(title)) return "/planning?tab=budgets"
  if (/goal/.test(title)) return "/planning?tab=goals"
  if (/bill/.test(title)) return "/planning?tab=bills"
  if (/subscription/.test(title)) return "/planning?tab=subscriptions"
  if (/debt|loan/.test(title)) return "/planning?tab=debts"
  if (/invit|household|family/.test(title)) return "/family-dashboard"
  if (n.type === "alert" || n.type === "prediction") return "/ai?tab=alerts"
  return null
}

// Stored icon colours are free text from the server; map them onto the theme's colours.
function iconTone(stored?: string): string {
  const c = (stored || "").toLowerCase()
  if (/red|rose/.test(c)) return "text-danger"
  if (/orange|amber|yellow/.test(c)) return "text-warning"
  if (/green|emerald/.test(c)) return "text-success"
  if (/primary|purple|violet|blue|teal|indigo/.test(c)) return "text-primary"
  return "text-muted-foreground"
}

export function NotificationsMenu() {
  const { t } = useTranslation()
  const router = useRouter()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [notifications, setNotifications] = useState<any[]>([])

  const failed = (what: string) => toast({ title: `Couldn't ${what}`, description: "Check your connection and try again.", variant: "destructive" })

  // One request helper: true only when the server confirmed it.
  const send = async (path: string, method: "POST" | "DELETE") => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/notifications${path}`, { method, credentials: "include" })
      return res.ok
    } catch {
      return false
    }
  }

  useEffect(() => {
    const load = async () => {
      try {
        const base = API_BASE
        const res = await fetch(`${base}/api/v1/notifications`, { credentials: "include" })
        if (res.ok) {
          const body = await res.json()
          setNotifications(body.data)
        }
      } catch {}
    }
    load()
  }, [])

  const unreadCount = notifications.filter((n) => !n.isRead).length

  const formatNotificationTime = (timestamp: Date | string) => {
    const now = new Date()
    const ts = new Date(timestamp)
    const diffInMinutes = Math.floor((now.getTime() - ts.getTime()) / (1000 * 60))

    if (diffInMinutes < 60) return `${diffInMinutes}m ago`
    if (diffInMinutes < 1440) return `${Math.floor(diffInMinutes / 60)}h ago`
    return `${Math.floor(diffInMinutes / 1440)}d ago`
  }

  const markAsRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)))
    if (!(await send(`/${id}/read`, "POST"))) {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: false } : n)))
      failed("mark it as read")
    }
  }

  const markAllRead = async () => {
    const before = notifications
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })))
    if (!(await send("/read-all", "POST"))) {
      setNotifications(before)
      failed("mark all as read")
    }
  }

  const clearAll = async () => {
    const before = notifications
    setNotifications([])
    if (!(await send("", "DELETE"))) {
      setNotifications(before)
      failed("clear notifications")
    }
  }

  const removeNotification = async (id: string) => {
    const before = notifications
    setNotifications((prev) => prev.filter((n) => n.id !== id))
    if (!(await send(`/${id}`, "DELETE"))) {
      setNotifications(before)
      failed("remove it")
    }
  }

  const openNotification = (notification: any) => {
    if (!notification.isRead) void markAsRead(notification.id)
    const href = notificationHref(notification)
    if (href) {
      setOpen(false)
      router.push(href)
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
        >
          <Bell className="w-5 h-5" />
          {}
          {unreadCount > 0 && (
            <span aria-hidden="true" className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white text-xs flex items-center justify-center font-medium">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="end" sideOffset={8}>
        <div className="bg-background rounded-lg shadow-lg border">
          <div className="flex items-center justify-between p-4 border-b">
            <h3 className="font-semibold text-foreground">{t("header.notifications")}</h3>
            {unreadCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={markAllRead}
                className="text-xs text-primary hover:text-primary hover:bg-primary/10"
              >
                {t("header.markAllRead")}
              </Button>
            )}
          </div>

          <div className="max-h-[min(24rem,60vh)] overflow-y-auto overscroll-contain">
            {notifications.length > 0 ? (
              <div className="divide-y divide-border">
                {notifications.map((notification) => {
                  const IconComponent = notification.type === "reminder" ? Calendar : notification.type === "summary" ? BarChart3 : AlertCircle
                  const href = notificationHref(notification)
                  return (
                    <div
                      key={notification.id}
                      role="button"
                      tabIndex={0}
                      className={`group p-4 hover:bg-muted transition-colors cursor-pointer focus-visible:outline-none focus-visible:bg-muted ${!notification.isRead ? "bg-primary/10" : ""}`}
                      onClick={() => openNotification(notification)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault()
                          openNotification(notification)
                        }
                      }}
                      aria-label={`${notification.title}${href ? " - open" : ""}`}
                    >
                      <div className="flex items-start gap-3">
                        <div className={`mt-0.5 ${iconTone(notification.iconColor)}`}>
                          <IconComponent className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1">
                              <p className={`text-sm font-medium text-foreground ${!notification.isRead ? "font-semibold" : ""}`}>
                                {notification.title}
                              </p>
                              <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{notification.message}</p>
                              <div className="flex items-center gap-2 mt-2">
                                <Clock className="w-3 h-3 text-muted-foreground" />
                                <span className="text-xs text-muted-foreground">{formatNotificationTime(notification.createdAt as any)}</span>
                                {!notification.isRead && <div className="w-2 h-2 bg-primary rounded-full ml-auto"></div>}
                              </div>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation()
                                removeNotification(notification.id)
                              }}
                              aria-label="Remove notification"
                              className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100 hover:bg-muted p-1 h-6 w-6"
                            >
                              <X className="w-3 h-3 text-muted-foreground" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="p-8 text-center">
                <Bell className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">{t("header.noNotifications")}</p>
              </div>
            )}
          </div>

          {notifications.length > 0 && (
            <div className="p-3 border-t bg-muted">
              <Button
                variant="ghost"
                size="sm"
                className="w-full text-xs text-muted-foreground hover:text-foreground"
                onClick={clearAll}
              >
                {t("header.clearAllNotifications")}
              </Button>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
