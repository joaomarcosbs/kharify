"use client"

import { useEffect, useMemo, useState } from "react"
import { AlertTriangle, CalendarClock, TrendingDown, Wallet } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/dashboard/stat-card"
import { ForecastChart } from "@/components/dashboard/forecast-chart"
import { useFormat } from "@/hooks/use-format"
import { usePrivacyStore } from "@/stores/privacy-store"
import { getForecast, type Forecast, type ForecastEvent } from "@/services/dashboard.service"

const HORIZONS = [30, 60, 90, 180]

const SOURCE_LABEL: Record<ForecastEvent["source"], string> = {
  bill: "Conta",
  invoice: "Fatura",
  detected: "Recorrente detectado",
}

function formatDay(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`)
  return d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" })
}

export default function ForecastPage() {
  const { formatCurrency } = useFormat()
  const hideBalances = usePrivacyStore((s) => s.hideBalances)
  const [days, setDays] = useState(60)
  const [includeDetected, setIncludeDetected] = useState(true)
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false
    getForecast(days, includeDetected)
      .then((f) => {
        if (cancelled) return
        setForecast(f)
        setError(false)
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => {
      cancelled = true
    }
  }, [days, includeDetected])

  const daysWithEvents = useMemo(() => forecast?.days.filter((d) => d.events.length > 0) ?? [], [forecast])

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Saldo Previsto"
        description="Contas, faturas de cartão e recorrências projetadas dia a dia sobre o saldo das suas contas."
        actions={
          <div className="flex items-center gap-2">
            {HORIZONS.map((h) => (
              <button
                key={h}
                onClick={() => setDays(h)}
                aria-pressed={days === h}
                className={`rounded-xl px-3 py-1.5 text-sm font-medium cursor-pointer transition-colors ${
                  days === h ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-muted/70"
                }`}
              >
                {h} dias
              </button>
            ))}
          </div>
        }
      />

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-500/20 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-400">
          Não foi possível carregar a previsão.
        </div>
      )}

      {forecast && (
        <>
          {forecast.firstNegativeDate && (
            <div role="alert" className="flex items-center gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="size-5 shrink-0" />
              <span>
                O saldo previsto fica negativo a partir de <strong>{formatDay(forecast.firstNegativeDate)}</strong>.
              </span>
            </div>
          )}

          <div className="grid gap-6 md:grid-cols-3">
            <StatCard
              title="Saldo hoje"
              value={formatCurrency(forecast.startBalance)}
              trend="Contas correntes e carteiras"
              trendDirection="neutral"
              icon={<Wallet className="size-5" />}
            />
            <StatCard
              title="Menor saldo"
              value={formatCurrency(forecast.lowestBalance)}
              trend={`em ${formatDay(forecast.lowestDate)}`}
              trendDirection={forecast.lowestBalance < 0 ? "down" : "neutral"}
              icon={<TrendingDown className="size-5" />}
            />
            <StatCard
              title={`Saldo em ${days} dias`}
              value={formatCurrency(forecast.endBalance)}
              trend={`${forecast.endBalance - forecast.startBalance >= 0 ? "+" : "-"}${formatCurrency(
                Math.abs(forecast.endBalance - forecast.startBalance),
              )} no período`}
              trendDirection={forecast.endBalance >= forecast.startBalance ? "up" : "down"}
              icon={<CalendarClock className="size-5" />}
            />
          </div>

          <div className="rounded-[24px] bg-background dark:bg-sidebar p-6 shadow-[0_20px_40px_-5px_rgba(0,0,0,0.06)] dark:shadow-[0_20px_40px_-5px_rgba(0,0,0,0.2)] flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-semibold text-base">Evolução do saldo</h3>
              <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDetected}
                  onChange={(e) => setIncludeDetected(e.target.checked)}
                />
                Incluir recorrências detectadas
              </label>
            </div>
            <ForecastChart days={forecast.days} hidden={hideBalances} />
          </div>

          <div className="rounded-[24px] bg-background dark:bg-sidebar p-6 shadow-[0_20px_40px_-5px_rgba(0,0,0,0.06)] dark:shadow-[0_20px_40px_-5px_rgba(0,0,0,0.2)] flex flex-col gap-4">
            <h3 className="font-semibold text-base">Movimentações previstas</h3>
            {daysWithEvents.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nada previsto neste período.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border/40">
                {daysWithEvents.map((day) => (
                  <li key={day.date} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="sm:w-40 text-sm font-medium capitalize">{formatDay(day.date)}</div>
                    <ul className="flex-1 flex flex-col gap-1">
                      {day.events.map((e, i) => (
                        <li key={i} className="flex items-center justify-between gap-4 text-sm">
                          <span>
                            {e.description}
                            <span className="ml-2 text-xs text-muted-foreground">{SOURCE_LABEL[e.source]}</span>
                          </span>
                          <span className={e.amount >= 0 ? "text-emerald-500" : "text-red-400"}>
                            {formatCurrency(e.amount)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="sm:w-36 text-right text-sm text-muted-foreground">
                      saldo {formatCurrency(day.balance)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  )
}
