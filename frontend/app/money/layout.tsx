import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Transactions",
  description: "Search, filter and edit your transactions and accounts.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
