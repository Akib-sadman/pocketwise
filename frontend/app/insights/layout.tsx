import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Insights",
  description: "Spending trends, cash flow, and reports.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
