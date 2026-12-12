import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Settings",
  description: "Account, security, and app preferences.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
