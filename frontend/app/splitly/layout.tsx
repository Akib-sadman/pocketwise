import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Splitly",
  description: "Split bills and expenses with friends and family.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
