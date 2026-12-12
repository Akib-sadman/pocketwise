import type { Metadata } from "next"
import { SplitlyShareViewClient } from "./share-view-client"

// The token is the only thing standing between this page and someone's group
// balance, so it must never end up in a search index or cache.
export const metadata: Metadata = {
  title: "Splitly",
  robots: { index: false, follow: false },
}

export default function SplitlyShareViewPage() {
  return <SplitlyShareViewClient />
}
