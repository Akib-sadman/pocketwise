import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Import / Export",
  description: "Download your transactions as a file, or bring in transactions from a CSV/XLSX file.",
  robots: { index: false, follow: false },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
