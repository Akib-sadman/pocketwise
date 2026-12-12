import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Expense History",
  description: "Your transaction history.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
