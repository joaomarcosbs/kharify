"use client"

import { useCallback, useEffect, useState } from "react"
import { Check, Sparkles, Undo2, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useFormat } from "@/hooks/use-format"
import { formatDate } from "@/lib/format"
import {
  recurringService,
  type RecurringDirection,
  type RecurringSuggestion,
} from "@/services/recurring.service"

interface RecurringSuggestionsProps {
  direction: RecurringDirection
  /** Chamado após cadastrar uma sugestão, para recarregar a lista de contas. */
  onConfirmed: () => void
}

function details(item: RecurringSuggestion) {
  return [
    item.kind === "fixed" ? "Valor fixo" : "Valor variável",
    `todo dia ${item.dayOfMonth}`,
    item.categoryName,
    `${item.occurrences} ocorrências`,
    item.active ? `próxima ~${formatDate(item.nextDate)}` : null,
  ]
    .filter(Boolean)
    .join(" · ")
}

export function RecurringSuggestions({ direction, onConfirmed }: RecurringSuggestionsProps) {
  const { formatCurrency } = useFormat()
  const [items, setItems] = useState<RecurringSuggestion[]>([])
  const [showDismissed, setShowDismissed] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setItems(await recurringService.findAll(direction, true))
  }, [direction])

  useEffect(() => {
    let cancelled = false
    recurringService.findAll(direction, true).then((data) => { if (!cancelled) setItems(data) })
    return () => { cancelled = true }
  }, [direction])

  const run = async (action: () => Promise<void>, confirmed = false) => {
    setError(null)
    try {
      await action()
      await load()
      if (confirmed) onConfirmed()
    } catch {
      setError("Não foi possível salvar. Tente novamente.")
    }
  }

  const suggested = items.filter((i) => i.status === "suggested")
  const dismissed = items.filter((i) => i.status === "dismissed")
  if (suggested.length === 0 && dismissed.length === 0) return null

  const income = direction === "entrada"

  return (
    <section className="flex flex-col gap-3 rounded-[24px] border border-border/60 bg-card p-5" aria-label="Sugestões do histórico">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
          <Sparkles className="size-4" />
        </span>
        <div>
          <h2 className="font-semibold">Sugeridas pelo seu histórico</h2>
          <p className="text-sm text-muted-foreground">
            Repetem-se todo mês no extrato e ainda não estão cadastradas. Confirmar cria uma
            {income ? " entrada" : " saída"} fixa mensal.
          </p>
        </div>
      </div>

      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}

      <ul className="flex flex-col gap-2">
        {suggested.map((item) => (
          <li key={`${item.type}|${item.key}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted/40 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate font-medium">
                {item.description}
                {item.isSubscription && (
                  <span className="ml-2 rounded-md bg-background px-1.5 py-0.5 align-middle text-[11px] font-medium text-muted-foreground">
                    Assinatura
                  </span>
                )}
                {!item.active && (
                  <span className="ml-2 rounded-md bg-amber-500/10 px-1.5 py-0.5 align-middle text-[11px] font-medium text-amber-600">
                    Parou de cobrar?
                  </span>
                )}
              </p>
              <p className="truncate text-[13px] text-muted-foreground">{details(item)}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-semibold tabular-nums">
                {item.kind === "variable" ? "~" : ""}
                {formatCurrency(item.expectedAmount)}
              </span>
              <Button size="sm" className="gap-1.5 rounded-xl" onClick={() => run(() => recurringService.confirm(item), true)}>
                <Check className="size-4" /> Cadastrar
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="gap-1.5 rounded-xl text-muted-foreground"
                aria-label={`Descartar ${item.description}`}
                onClick={() => run(() => recurringService.dismiss(item))}
              >
                <X className="size-4" /> Não é recorrente
              </Button>
            </div>
          </li>
        ))}
      </ul>

      {dismissed.length > 0 && (
        <>
          <button
            type="button"
            className="self-start text-sm text-muted-foreground underline-offset-4 hover:underline"
            onClick={() => setShowDismissed((v) => !v)}
            aria-expanded={showDismissed}
          >
            {showDismissed ? "Ocultar" : "Mostrar"} descartadas ({dismissed.length})
          </button>
          {showDismissed && (
            <ul className="flex flex-col gap-2">
              {dismissed.map((item) => (
                <li key={`${item.type}|${item.key}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2 text-muted-foreground">
                  <span className="truncate">{item.description} · {formatCurrency(item.expectedAmount)}</span>
                  {item.dismissalId && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="gap-1.5 rounded-xl"
                      onClick={() => run(() => recurringService.restore(item.dismissalId!))}
                    >
                      <Undo2 className="size-4" /> Restaurar
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
