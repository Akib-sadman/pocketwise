import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "AI",
  description: "Ask about your finances, or review proactive alerts.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
