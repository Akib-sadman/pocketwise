import { describe, it, expect } from "vitest"
import { calendarDateToUtcNoon, ymdToUtcNoon, utcDayStart, utcDayEnd, todayYmd, currentMonth } from "./dates"

// Built from local components so every assertion holds whatever zone the test runs in.
const justAfterLocalMidnight = new Date(2026, 10, 1, 0, 30)
const lateEvening = new Date(2026, 10, 30, 23, 45)

describe("calendar dates", () => {
  it("keeps the picked day, never the previous one, just after local midnight", () => {
    expect(calendarDateToUtcNoon(justAfterLocalMidnight).toISOString()).toBe("2026-11-01T12:00:00.000Z")
    expect(calendarDateToUtcNoon(new Date(2026, 10, 1)).toISOString()).toBe("2026-11-01T12:00:00.000Z")
  })

  it("keeps the picked day late in the evening", () => {
    expect(calendarDateToUtcNoon(lateEvening).toISOString()).toBe("2026-11-30T12:00:00.000Z")
  })

  it("turns a YYYY-MM-DD string into the same day at noon UTC", () => {
    expect(ymdToUtcNoon("2026-11-01").toISOString()).toBe("2026-11-01T12:00:00.000Z")
    expect(ymdToUtcNoon("2026-11-01").toISOString().split("T")[0]).toBe("2026-11-01")
  })

  it("filters over the whole UTC day that was picked, so noon-stored rows on the end date are included", () => {
    const picked = new Date(2026, 10, 5)
    expect(utcDayStart(picked).toISOString()).toBe("2026-11-05T00:00:00.000Z")
    expect(utcDayEnd(picked).toISOString()).toBe("2026-11-05T23:59:59.999Z")
    const stored = ymdToUtcNoon("2026-11-05")
    expect(stored >= utcDayStart(picked) && stored <= utcDayEnd(picked)).toBe(true)
  })

  it("reports today and this month by the local calendar", () => {
    expect(todayYmd(justAfterLocalMidnight)).toBe("2026-11-01")
    expect(currentMonth(justAfterLocalMidnight)).toBe("2026-11")
    expect(todayYmd(new Date(2026, 0, 5))).toBe("2026-01-05")
  })
})
