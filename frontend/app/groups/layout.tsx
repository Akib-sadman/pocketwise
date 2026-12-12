import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Splitly Groups",
  description: "Split expenses with groups.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
