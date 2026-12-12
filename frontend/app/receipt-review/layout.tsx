import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Receipt Review",
  description: "Upload and process receipts with AI.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
