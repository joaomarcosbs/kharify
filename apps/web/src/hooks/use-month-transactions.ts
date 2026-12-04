import { useCallback, useEffect, useRef, useState } from "react"
import { shiftMonth } from "@/lib/cycle"
import { transactionsService } from "@/services/transactions.service"
import type { Transaction } from "@/types/entities"

/** How many months around the shown one are fetched in the background. */
const PREFETCH = 2

/**
 * Transactions of one budget month. Neighbouring months (±2) are prefetched so paging
 * with the arrows is instant; `reload` drops the cache after an edit.
 */
export function useMonthTransactions(month: string) {
  const cache = useRef(new Map<string, Promise<Transaction[]>>())
  const [state, setState] = useState<{ month: string; data: Transaction[]; failed: boolean } | null>(null)
  const [version, setVersion] = useState(0)

  const load = useCallback((m: string) => {
    let promise = cache.current.get(m)
    if (!promise) {
      promise = transactionsService.findAll({ month: m })
      cache.current.set(m, promise)
      // A failed request must not stay cached.
      promise.catch(() => cache.current.delete(m))
    }
    return promise
  }, [])

  useEffect(() => {
    let cancelled = false
    load(month)
      .then((data) => !cancelled && setState({ month, data, failed: false }))
      .catch(() => !cancelled && setState({ month, data: [], failed: true }))
      .then(async () => {
        // Nearest months first, one at a time, so they never compete with the visible one.
        for (let i = 1; i <= PREFETCH && !cancelled; i++) {
          await load(shiftMonth(month, -i)).catch(() => undefined)
          await load(shiftMonth(month, i)).catch(() => undefined)
        }
      })
    return () => {
      cancelled = true
    }
  }, [month, load, version])

  const reload = useCallback(() => {
    cache.current.clear()
    setVersion((v) => v + 1)
  }, [])

  const ready = state?.month === month
  return {
    transactions: ready ? state.data : [],
    loading: !ready,
    failed: ready ? state.failed : false,
    reload,
  }
}
