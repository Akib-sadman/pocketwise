import type { MetadataRoute } from "next"

export default function robots(): MetadataRoute.Robots {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/accounts",
        "/ai",
        "/ai-assistant",
        "/ai-insights",
        "/analytics",
        "/bills",
        "/budget-planning",
        "/debts",
        "/expense-history",
        "/family-dashboard",
        "/goals",
        "/groups",
        "/import-export",
        "/insights",
        "/money",
        "/more",
        "/onboarding",
        "/receipt-review",
        "/reports",
        "/settings",
        "/splitly",
        "/subscriptions",
      ],
    },
    sitemap: `${appUrl}/sitemap.xml`,
  }
}
