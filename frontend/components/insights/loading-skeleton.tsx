import { Skeleton } from "@/components/ui/skeleton"

// Placeholder that matches the shape of the finished tab, so the page does not collapse and jump when data arrives.
export function InsightsLoadingSkeleton({ tiles = 0, chartHeight = 220 }: { tiles?: number; chartHeight?: number }) {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      {tiles > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: tiles }).map((_, i) => (
            <Skeleton key={i} className="h-[118px] rounded-xl" />
          ))}
        </div>
      )}
      <Skeleton className="w-full rounded-xl" style={{ height: chartHeight + 130 }} />
    </div>
  )
}

export function ChartLoadingSkeleton({ height = 220 }: { height?: number }) {
  return <Skeleton className="w-full rounded-lg" style={{ height }} aria-busy="true" aria-label="Loading" />
}
