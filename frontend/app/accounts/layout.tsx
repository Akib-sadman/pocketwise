import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Accounts",
  description: "Manage your linked accounts and balances.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
