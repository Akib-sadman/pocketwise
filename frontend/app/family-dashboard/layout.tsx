import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Family Dashboard",
  description: "Shared transactions and budgets across your household.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
