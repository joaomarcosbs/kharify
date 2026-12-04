/**
 * Budget month ("YYYY-MM") that contains today. With a cycle start day of 5, the month
 * runs from the 5th to the 4th of the next one and is named after the month it starts
 * in, so on Nov 3rd the current month is still October's.
 */
export function currentCycleMonth(startDay = 1, now: Date = new Date()): string {
  const base = now.getDate() >= startDay ? 0 : -1
  const d = new Date(now.getFullYear(), now.getMonth() + base, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}
