"use client"

import { Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useFormat } from "@/hooks/use-format"
import type { LimitState, SpendingLimitStatus } from "@/services/spending-limits.service"

const STATE_STYLE: Record<LimitState, { bar: string; text: string; label: string }> = {
  ok: { bar: "bg-emerald-500", text: "text-emerald-500", label: "Dentro do limite" },
  warning: { bar: "bg-amber-500", text: "text-amber-500", label: "Perto do limite" },
  exceeded: { bar: "bg-red-500", text: "text-red-500", label: "Limite ultrapassado" },
}

export function limitTitle(limit: Pick<SpendingLimitStatus, "costCenterName" | "categoryName">) {
  if (limit.costCenterName && limit.categoryName) return `${limit.costCenterName} · ${limit.categoryName}`
  return limit.costCenterName ?? limit.categoryName ?? "Limite"
}

export function LimitProgressCard({
  limit,
  onDelete,
}: {
  limit: SpendingLimitStatus
  onDelete?: () => void
}) {
  const { formatCurrency } = useFormat()
  const style = STATE_STYLE[limit.state]
  const width = Math.min(100, Math.max(0, limit.percent))

  return (
    <div className="flex flex-col gap-3 rounded-[24px] border border-border/60 bg-card p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{limitTitle(limit)}</p>
          <p className={`text-[13px] font-medium ${style.text}`}>{style.label}</p>
        </div>
        {onDelete && (
          <Button
            variant="ghost"
            size="icon"
            className="size-8 shrink-0 text-muted-foreground"
            aria-label={`Excluir limite ${limitTitle(limit)}`}
            onClick={() => {
              if (confirm("Excluir este limite?")) onDelete()
            }}
          >
            <Trash2 className="size-4" />
          </Button>
        )}
      </div>

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(width)}
        aria-label={`${limitTitle(limit)}: ${limit.percent}% do limite`}
        className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className={`h-full rounded-full ${style.bar}`} style={{ width: `${width}%` }} />
      </div>

      <div className="flex items-baseline justify-between text-sm">
        <span className="tabular-nums">
          <strong>{formatCurrency(limit.spent)}</strong>{" "}
          <span className="text-muted-foreground">de {formatCurrency(limit.limit)}</span>
        </span>
        <span className={`tabular-nums font-medium ${limit.remaining < 0 ? "text-red-500" : "text-muted-foreground"}`}>
          {limit.remaining < 0
            ? `${formatCurrency(-limit.remaining)} acima`
            : `${formatCurrency(limit.remaining)} restantes`}
        </span>
      </div>
    </div>
  )
}
