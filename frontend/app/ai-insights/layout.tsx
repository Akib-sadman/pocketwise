import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "AI Alerts",
  description: "AI-generated financial alerts and insights.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
