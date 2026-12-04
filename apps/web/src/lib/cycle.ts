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

/** "YYYY-MM" key `delta` months after (or before, when negative) the given one. */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

/** "novembro de 2026", or "05 nov – 04 dez" when the budget month does not start on day 1. */
export function monthLabel(month: string, startDay = 1): string {
  const [y, m] = month.split("-").map(Number)
  if (startDay <= 1) {
    return new Date(y, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
  }
  const start = new Date(y, m - 1, startDay)
  const last = new Date(y, m, startDay - 1)
  const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "")
  return `${fmt(start)} – ${fmt(last)} ${last.getFullYear()}`
}
