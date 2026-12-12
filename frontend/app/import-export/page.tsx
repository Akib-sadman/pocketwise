"use client"

import AuthGuard from "../../components/auth-guard"
import ImportExport from "../../import-export"

export default function ImportExportPage() {
  return (
    <AuthGuard>
      <ImportExport />
    </AuthGuard>
  )
}
