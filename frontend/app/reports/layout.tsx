import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Reports",
  description: "Personal financial reports and forecasts.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
