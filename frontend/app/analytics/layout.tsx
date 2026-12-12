import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Spending Analytics",
  description: "Spending trends and category breakdowns.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
