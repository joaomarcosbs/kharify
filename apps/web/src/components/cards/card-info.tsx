"use client"

import { CalendarClock, CreditCard, Wallet } from "lucide-react"
import type { Account } from "@/types/entities"
import { useFormat } from "@/hooks/use-format"
import { formatDate } from "@/lib/format"
import { cardSubtitle, cardUsage } from "./card-utils"

/** Barra de uso do limite + vencimento e pagamento mínimo. Tolera cartões sem metadados. */
export function CardInfo({ account, compact = false }: { account: Account; compact?: boolean }) {
  const { formatCurrency } = useFormat()
  const usage = cardUsage(account)
  const subtitle = cardSubtitle(account)
  const barColor =
    usage.percent === null ? "bg-primary" : usage.percent >= 90 ? "bg-red-500" : usage.percent >= 70 ? "bg-amber-500" : "bg-emerald-500"

  return (
    <div className="flex flex-col gap-4">
      {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}

      <div>
        <div className="mb-1.5 flex items-end justify-between gap-3">
          <div>
            <p className="text-xs text-muted-foreground">{usage.limit !== null ? "Limite usado" : "Fatura em aberto"}</p>
            <p className={`${compact ? "text-xl" : "text-2xl"} font-semibold tracking-tight tabular-nums`}>
              {formatCurrency(usage.used)}
            </p>
          </div>
          {usage.limit !== null && (
            <div className="text-right">
              <p className="text-xs text-muted-foreground">de {formatCurrency(usage.limit)}</p>
              {usage.available !== null && (
                <p className="text-xs font-medium text-muted-foreground tabular-nums">
                  {formatCurrency(usage.available)} disponível
                </p>
              )}
            </div>
          )}
        </div>
        {usage.percent !== null && (
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted/70" role="progressbar" aria-valuenow={Math.round(usage.percent)} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full rounded-full ${barColor} transition-all`} style={{ width: `${usage.percent}%` }} />
          </div>
        )}
      </div>

      {(account.billDueDate || account.minimumPayment != null) && (
        <div className="grid grid-cols-2 gap-4 text-sm">
          {account.billDueDate && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <CalendarClock className="size-4 shrink-0" />
              <span>
                Vence em <strong className="font-medium text-foreground">{formatDate(account.billDueDate)}</strong>
              </span>
            </div>
          )}
          {account.minimumPayment != null && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Wallet className="size-4 shrink-0" />
              <span>
                Mínimo <strong className="font-medium text-foreground tabular-nums">{formatCurrency(account.minimumPayment)}</strong>
              </span>
            </div>
          )}
        </div>
      )}

      {!account.pluggyAccountId && usage.limit === null && !account.billDueDate && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <CreditCard className="size-3.5 shrink-0" />
          Cartão manual: conecte via Open Finance para ver limite e vencimento.
        </p>
      )}
    </div>
  )
}
