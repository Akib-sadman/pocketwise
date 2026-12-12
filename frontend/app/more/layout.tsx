import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "More",
  description: "Documents and data.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
