// The vendor shown in front of a description in the transaction table. Empty when it would repeat the
// description or when there is no description to put it in front of (so no dangling separator).
export function vendorPrefix(vendor: string | null | undefined, description: string | null | undefined): string | null {
  const v = (vendor ?? "").trim()
  const d = (description ?? "").trim()
  if (!v || v === d) return null
  return d ? `${v} · ` : v
}
