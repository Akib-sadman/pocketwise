"use client"

import AuthGuard from "../../components/auth-guard"
import ReceiptReview from "../../receipt-review"

export default function ReceiptReviewPage() {
  return (
    <AuthGuard>
      <ReceiptReview />
    </AuthGuard>
  )
}
