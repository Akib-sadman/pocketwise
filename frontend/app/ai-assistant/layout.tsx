import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Ask AI",
  description: "Ask questions about your finances, grounded in your real data.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
