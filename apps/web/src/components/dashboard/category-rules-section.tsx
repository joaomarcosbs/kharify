"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { ColumnDef } from "@tanstack/react-table"
import { Wand2 } from "lucide-react"

import { DataTable } from "@/components/dashboard/data-table"
import { RowActions } from "@/components/dashboard/row-actions"
import { Button } from "@/components/ui/button"
import { CategoryRuleFormSheet } from "@/components/forms/category-rule-form-sheet"
import { categoryRulesService } from "@/services/category-rules.service"
import { costCentersService } from "@/services/cost-centers.service"
import type { Category, CategoryRule, CostCenter } from "@/types/entities"

const TYPE_LABELS = { entrada: "Entradas", saida: "Saídas" } as const

function summary(categorized: number) {
  if (categorized === 0) return "Nenhuma transação precisou de ajuste."
  return `${categorized} transaç${categorized === 1 ? "ão atualizada" : "ões atualizadas"}.`
}

export function CategoryRulesSection({ categories }: { categories: Category[] }) {
  const [rules, setRules] = useState<CategoryRule[]>([])
  const [costCenters, setCostCenters] = useState<CostCenter[]>([])
  const [message, setMessage] = useState<string | null>(null)
  const [applying, setApplying] = useState(false)

  const load = useCallback(async () => {
    setRules(await categoryRulesService.findAll())
  }, [])

  useEffect(() => {
    let cancelled = false
    categoryRulesService.findAll().then((items) => {
      if (!cancelled) setRules(items)
    })
    costCentersService.findAll().then((items) => {
      if (!cancelled) setCostCenters(items)
    })
    return () => { cancelled = true }
  }, [])

  const apply = async () => {
    setApplying(true)
    try {
      setMessage(summary(await categoryRulesService.apply()))
    } catch {
      setMessage("Não foi possível aplicar as regras.")
    } finally {
      setApplying(false)
    }
  }

  const columns = useMemo<ColumnDef<CategoryRule, unknown>[]>(() => [
    {
      accessorKey: "pattern",
      header: "Descrição contém",
      cell: ({ row }) => <span className="font-medium">{row.original.pattern}</span>,
    },
    {
      id: "category",
      header: "Categoria",
      accessorFn: (r) => categories.find((c) => c.id === r.categoryId)?.name ?? "—",
      cell: ({ getValue }) => <span className="text-muted-foreground">{getValue() as string}</span>,
    },
    {
      id: "costCenter",
      header: "Centro de custos",
      accessorFn: (r) => costCenters.find((c) => c.id === r.costCenterId)?.name ?? "—",
      cell: ({ getValue }) => <span className="text-muted-foreground">{getValue() as string}</span>,
    },
    {
      id: "type",
      header: "Aplica a",
      accessorFn: (r) => (r.transactionType ? TYPE_LABELS[r.transactionType] : "Entradas e saídas"),
      cell: ({ getValue }) => <span className="text-muted-foreground">{getValue() as string}</span>,
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <RowActions
          deleteConfirmMessage={`Excluir a regra "${row.original.pattern}"? Transações já categorizadas não mudam.`}
          onDelete={async () => { await categoryRulesService.remove(row.original.id); await load() }}
        />
      ),
    },
  ], [categories, costCenters, load])

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Regras de categorização</h2>
          <p className="text-sm text-muted-foreground">
            Aplicadas às transações sem categoria, antes da categoria sugerida pelo banco (Pluggy).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="rounded-xl gap-2" onClick={apply} disabled={applying}>
            <Wand2 className="size-4" />
            Aplicar agora
          </Button>
          <CategoryRuleFormSheet
            categories={categories}
            onRuleSaved={(n) => { setMessage(summary(n)); load() }}
          />
        </div>
      </div>

      {message && <p className="text-sm text-muted-foreground" role="status">{message}</p>}

      <DataTable
        columns={columns}
        data={rules}
        emptyMessage="Nenhuma regra criada"
        searchKey="pattern"
        searchPlaceholder="Buscar regra..."
      />
    </section>
  )
}
