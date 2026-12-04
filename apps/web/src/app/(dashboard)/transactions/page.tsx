"use client"

import { useCallback, useEffect, useState, useMemo } from "react"
import { PendingBadge } from "@/components/transactions/pending-badge"
import { ColumnDef } from "@tanstack/react-table"
import { PageHeader } from "@/components/page-header"
import { DataTable } from "@/components/dashboard/data-table"
import type { Transaction, Category, Account } from "@/types/entities"
import { transactionsService, type TransactionMonth } from "@/services/transactions.service"
import { categoriesService } from "@/services/categories.service"
import { accountsService } from "@/services/accounts.service"
import { formatDate } from "@/lib/format"
import { useFormat } from "@/hooks/use-format"
import { TRANSACTION_TYPES } from "@/types/enums"
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { currentCycleMonth, monthLabel, shiftMonth } from "@/lib/cycle"
import { useMonthTransactions } from "@/hooks/use-month-transactions"
import { useOrganizationStore } from "@/stores/organization-store"
import { TransactionFormSheet } from "@/components/forms/transaction-form-sheet"
import { TopCategoriesChart } from "@/components/dashboard/top-categories-chart"
import { StatCard } from "@/components/dashboard/stat-card"
import { RowActions } from "@/components/dashboard/row-actions"

const typeConfig = {
  entrada: { icon: ArrowDownLeft, color: "text-emerald-500", bg: "bg-emerald-500/10" },
  saida: { icon: ArrowUpRight, color: "text-red-400", bg: "bg-red-400/10" },
  transferencia: { icon: ArrowLeftRight, color: "text-blue-400", bg: "bg-blue-400/10" },
}

export default function TransacoesPage() {
  const cycleStartDay = useOrganizationStore((s) => s.activeOrganization?.cycleStartDay) ?? 1
  const [month, setMonth] = useState(() => currentCycleMonth(cycleStartDay))
  const [months, setMonths] = useState<TransactionMonth[]>([])
  const { transactions, loading, failed, reload } = useMonthTransactions(month)
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  const { formatCurrency } = useFormat()

  useEffect(() => {
    transactionsService.getMonths().then(setMonths).catch(() => undefined)
    categoriesService.findAll().then(setCategories)
    accountsService.findAll().then(setAccounts)
  }, [])

  const getCategoryName = (id?: string | null) => {
    if (!id) return "—"
    return categories.find((c) => c.id === id)?.name ?? "—"
  }

  const getAccountName = (id: string) => {
    return accounts.find((a) => a.id === id)?.name ?? "—"
  }

  // Same rules as the dashboard: invoice payments are internal movement and pending rows
  // are not posted yet, so neither counts.
  const counted = useMemo(() => transactions.filter((t) => !t.isCardPayment && !t.isPending), [transactions])
  const pendingCount = transactions.filter((t) => t.isPending).length

  const totalEntradas = useMemo(() =>
    counted.filter(t => t.type === 'entrada').reduce((acc, t) => acc + t.amount, 0),
  [counted])

  const totalSaidas = useMemo(() =>
    counted.filter(t => t.type === 'saida').reduce((acc, t) => acc + t.amount, 0),
  [counted])

  const monthKeys = useMemo(() => {
    const keys = new Set(months.map((m) => m.month))
    keys.add(month)
    return [...keys].sort().reverse()
  }, [months, month])
  const newest = monthKeys[0]
  const oldest = monthKeys[monthKeys.length - 1]
  const countOf = (key: string) => months.find((m) => m.month === key)?.count ?? 0

  const refreshAfterChange = useCallback(() => {
    reload()
    transactionsService.getMonths().then(setMonths).catch(() => undefined)
  }, [reload])

  const columns = useMemo<ColumnDef<Transaction, unknown>[]>(() => [
    {
      accessorKey: "date",
      header: "Data",
      cell: ({ row }) => <span className="text-muted-foreground">{formatDate(row.original.date)}</span>,
    },
    {
      accessorFn: (row) => row.description || "Sem descrição",
      id: "description",
      header: "Descrição",
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{row.original.description || "Sem descrição"}</span>
          {row.original.isPending && <PendingBadge />}
        </div>
      ),
    },
    {
      accessorKey: "type",
      header: "Tipo",
      cell: ({ row }) => {
        const t = row.original
        const config = typeConfig[t.type]
        const Icon = config.icon
        return (
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[13px] font-medium ${config.bg} ${config.color}`}>
            <Icon className="size-3.5" />
            {TRANSACTION_TYPES[t.type]}
          </span>
        )
      },
      filterFn: (row, id, value) => {
        if (!value || value === "todas") return true
        return row.original.type === value
      },
    },
    {
      accessorFn: (row) => getCategoryName(row.categoryId),
      id: "category",
      header: "Categoria",
      cell: ({ getValue }) => <span className="text-muted-foreground">{getValue() as string}</span>,
    },
    {
      accessorFn: (row) => getAccountName(row.accountId),
      id: "account",
      header: "Conta",
      cell: ({ getValue }) => <span>{getValue() as string}</span>,
    },
    {
      accessorKey: "amount",
      header: "Valor",
      cell: ({ row }) => {
        const t = row.original
        return (
          <span className={`font-semibold tabular-nums ${typeConfig[t.type].color}`}>
            {t.type === "entrada" ? "+" : t.type === "saida" ? "-" : ""}
            {formatCurrency(t.amount)}
          </span>
        )
      },
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => {
        const t = row.original
        return (
          <RowActions
            deleteConfirmMessage="Tem certeza que deseja excluir esta transação?"
            onEdit={() => setEditingTransaction(t)}
            onDelete={async () => {
              await transactionsService.remove(t.id)
              refreshAfterChange()
            }}
          />
        )
      },
    },
  ], [formatCurrency, categories, accounts, refreshAfterChange])

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-8">
      <PageHeader
        title="Transações"
        description="Movimentações financeiras, um mês por vez."
        actions={<TransactionFormSheet onTransactionSaved={refreshAfterChange} />}
      />

      {/* Seletor de mês */}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          size="icon"
          className="rounded-xl"
          aria-label="Mês anterior"
          disabled={month <= oldest}
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <select
          aria-label="Mês"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="h-10 rounded-xl border border-border/50 bg-transparent px-3 text-sm font-medium capitalize focus:outline-none focus:ring-2 focus:ring-ring"
        >
          {monthKeys.map((key) => (
            <option key={key} value={key}>
              {monthLabel(key, cycleStartDay)} ({countOf(key)})
            </option>
          ))}
        </select>
        <Button
          variant="outline"
          size="icon"
          className="rounded-xl"
          aria-label="Próximo mês"
          disabled={month >= newest}
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          <ChevronRight className="size-4" />
        </Button>
        {month !== currentCycleMonth(cycleStartDay) && (
          <Button variant="ghost" className="rounded-xl" onClick={() => setMonth(currentCycleMonth(cycleStartDay))}>
            Mês atual
          </Button>
        )}
      </div>

      {failed && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/20 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-400">
          <span>Não foi possível carregar este mês.</span>
          <button onClick={reload} className="rounded-xl px-3 py-1.5 font-medium hover:bg-rose-500/10 cursor-pointer">
            Tentar novamente
          </button>
        </div>
      )}

      {/* Resumo e Gráfico */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <div className="flex flex-col gap-4 lg:col-span-1 h-full">
          <StatCard
            className="flex-1"
            title="Total Entradas"
            value={formatCurrency(totalEntradas)}
            trend={pendingCount > 0 ? `${pendingCount} pendente${pendingCount === 1 ? "" : "s"} fora da soma` : undefined}
            trendDirection="neutral"
            icon={<ArrowDownLeft />}
          />
          <StatCard
            className="flex-1"
            title="Total Saídas"
            value={formatCurrency(totalSaidas)}
            trendDirection="down"
            icon={<ArrowUpRight />}
          />
        </div>
        <div className="lg:col-span-2 h-full">
          <TopCategoriesChart transactions={transactions} categories={categories} subtitle={`Maiores despesas · ${monthLabel(month, cycleStartDay)}`} />
        </div>
      </div>

      {/* Tabela */}
      <DataTable
        columns={columns}
        data={transactions}
        emptyMessage={loading ? "Carregando..." : "Nenhuma transação neste mês"}
        searchKey="description"
        searchPlaceholder="Buscar neste mês..."
      />

      <TransactionFormSheet
        initialData={editingTransaction}
        open={!!editingTransaction}
        onOpenChange={(open) => !open && setEditingTransaction(null)}
        onTransactionSaved={refreshAfterChange}
      />
    </div>
  )
}
