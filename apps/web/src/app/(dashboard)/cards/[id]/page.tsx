"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { PendingBadge } from "@/components/transactions/pending-badge"
import { useParams, useRouter } from "next/navigation"
import { ColumnDef } from "@tanstack/react-table"
import { ArrowDownLeft, ArrowUpRight, CreditCard } from "lucide-react"
import { PageHeader } from "@/components/page-header"
import { DataTable } from "@/components/dashboard/data-table"
import { CardInfo } from "@/components/cards/card-info"
import { cardSubtitle } from "@/components/cards/card-utils"
import { accountsService } from "@/services/accounts.service"
import { transactionsService } from "@/services/transactions.service"
import { useFormat } from "@/hooks/use-format"
import { formatDate, formatMonthYear } from "@/lib/format"
import type { Account, Transaction } from "@/types/entities"

/** Fatura da compra: a informada pela API ou, na falta dela, o mês do calendário da data. */
function invoiceKey(t: Transaction): string {
  if (t.invoiceMonth && /^\d{4}-\d{2}$/.test(t.invoiceMonth)) return t.invoiceMonth
  const month = String(t.date ?? "").slice(0, 7)
  return /^\d{4}-\d{2}$/.test(month) ? month : "sem-data"
}

export default function CartaoDetalhePage() {
  const params = useParams()
  const router = useRouter()
  const cardId = params.id as string
  const { formatCurrency } = useFormat()

  const [account, setAccount] = useState<Account | null>(null)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [acc, txs] = await Promise.all([
        accountsService.findOne(cardId),
        transactionsService.findAll({ accountId: cardId }),
      ])
      setAccount(acc)
      setTransactions(Array.isArray(txs) ? txs : [])
      setError(false)
    } catch (err) {
      console.error("Failed to load card:", err)
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [cardId])

  useEffect(() => {
    load()
  }, [load])

  // Contas que não são cartão têm a página /accounts/[id].
  useEffect(() => {
    if (account && account.type !== "cartao") router.replace(`/accounts/${cardId}`)
  }, [account, cardId, router])

  const months = useMemo(
    () => Array.from(new Set(transactions.map(invoiceKey))).sort().reverse(),
    [transactions]
  )
  const activeMonth = selectedMonth && months.includes(selectedMonth) ? selectedMonth : (months[0] ?? null)

  const { purchases, payments, total, pendingTotal } = useMemo(() => {
    const inMonth = transactions.filter((t) => activeMonth !== null && invoiceKey(t) === activeMonth)
    const purchases = inMonth.filter((t) => !t.isCardPayment)
    const payments = inMonth.filter((t) => t.isCardPayment)
    // Compras (saída) somam, estornos (entrada) abatem. Pagamentos de fatura não entram.
    const sumOf = (list: Transaction[]) =>
      list.reduce((sum, t) => {
        const amount = Number(t.amount) || 0
        if (t.type === "saida") return sum + amount
        if (t.type === "entrada") return sum - amount
        return sum
      }, 0)
    // Pendentes ainda não foram lançadas: ficam separadas do total lançado.
    const total = sumOf(purchases.filter((t) => !t.isPending))
    const pendingTotal = sumOf(purchases.filter((t) => t.isPending))
    return { purchases, payments, total, pendingTotal }
  }, [transactions, activeMonth])

  const columns = useMemo<ColumnDef<Transaction, unknown>[]>(
    () => [
      {
        accessorKey: "date",
        header: "Data",
        size: 120,
        cell: ({ row }) => <span className="text-muted-foreground">{formatDate(row.original.date)}</span>,
      },
      {
        accessorFn: (row) => row.description || "Sem descrição",
        id: "description",
        header: "Descrição",
        cell: ({ row }) => {
          const t = row.original
          const showInstallment = (t.installmentTotal ?? 0) > 1
          return (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{t.description || "Sem descrição"}</span>
              {t.isPending && <PendingBadge />}
              {showInstallment && (
                <span className="rounded-md border border-border/60 bg-muted/50 px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                  {t.installmentNumber ?? "?"}/{t.installmentTotal}
                </span>
              )}
            </div>
          )
        },
      },
      {
        accessorFn: (row) => row.category?.name ?? "—",
        id: "category",
        header: "Categoria",
        cell: ({ getValue }) => <span className="text-xs text-muted-foreground">{getValue() as string}</span>,
      },
      {
        accessorKey: "amount",
        header: "Valor",
        size: 150,
        cell: ({ row }) => {
          const t = row.original
          const isCredit = t.type === "entrada"
          const Icon = isCredit ? ArrowDownLeft : ArrowUpRight
          return (
            <span className={`inline-flex items-center gap-1 font-semibold tabular-nums ${isCredit ? "text-emerald-500" : "text-foreground"}`}>
              <Icon className="size-3 shrink-0" />
              {isCredit ? "+" : ""}
              {formatCurrency(Number(t.amount) || 0)}
            </span>
          )
        },
      },
    ],
    [formatCurrency]
  )

  if (loading || (account && account.type !== "cartao")) {
    return (
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-8 py-20">
        <p className="text-center text-muted-foreground">Carregando...</p>
      </div>
    )
  }

  if (error || !account) {
    return (
      <div className="mx-auto flex w-full max-w-[1400px] flex-col items-center gap-4 py-20 text-center">
        <p className="text-muted-foreground">Não foi possível carregar este cartão.</p>
        <button
          onClick={() => {
            setLoading(true)
            load()
          }}
          className="cursor-pointer rounded-xl border border-border/60 px-4 py-2 text-sm font-medium transition-colors hover:bg-muted/50"
        >
          Tentar novamente
        </button>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-8">
      <PageHeader
        title={account.name}
        description={cardSubtitle(account) || "Cartão de crédito"}
        breadcrumbs={[{ label: "Cartões", href: "/cards" }, { label: account.name }]}
      />

      <div className="rounded-[24px] bg-background p-8 shadow-[0_20px_40px_-5px_rgba(0,0,0,0.06)] transition-all duration-200 dark:bg-sidebar dark:shadow-[0_20px_40px_-5px_rgba(0,0,0,0.2)]">
        <div className="flex items-start gap-6">
          <div className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500">
            <CreditCard className="size-7" />
          </div>
          <div className="min-w-0 flex-1">
            <CardInfo account={account} />
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">Fatura</h2>
            {activeMonth && (
              <p className="mt-1 text-sm text-muted-foreground">
                Fatura de {formatMonthYear(activeMonth)}: lançado{" "}
                <strong className="font-semibold tabular-nums text-foreground">{formatCurrency(total)}</strong>
                {pendingTotal !== 0 && (
                  <>
                    {" "}+ pendente{" "}
                    <strong className="font-semibold tabular-nums text-amber-600 dark:text-amber-400">{formatCurrency(pendingTotal)}</strong>
                    {" "}= previsto{" "}
                    <strong className="font-semibold tabular-nums text-foreground">{formatCurrency(total + pendingTotal)}</strong>
                  </>
                )}
              </p>
            )}
          </div>
          {months.length > 0 && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              Fatura
              <select
                value={activeMonth ?? ""}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="flex h-10 items-center rounded-xl border border-border/50 bg-transparent px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                {months.map((month) => (
                  <option key={month} value={month}>
                    {formatMonthYear(month)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <DataTable
          columns={columns}
          data={purchases}
          emptyMessage="Nenhuma compra nesta fatura"
          searchKey="description"
          searchPlaceholder="Buscar compra..."
        />
      </div>

      {payments.length > 0 && (
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="text-base font-semibold">Pagamentos de fatura</h2>
            <p className="text-xs text-muted-foreground">Movimentação entre suas contas: não entra no total da fatura nem nos gastos.</p>
          </div>
          <ul className="divide-y divide-border/40 rounded-2xl border border-border/50 bg-background text-sm dark:bg-sidebar">
            {payments.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-4 px-4 py-3">
                <span className="min-w-0 break-words">
                  <span className="mr-3 text-muted-foreground">{formatDate(t.date)}</span>
                  {t.description || "Pagamento de fatura"}
                </span>
                <span className="shrink-0 font-semibold tabular-nums text-emerald-500">
                  {formatCurrency(Number(t.amount) || 0)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
