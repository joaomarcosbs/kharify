"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { ColumnDef } from "@tanstack/react-table"
import { Target } from "lucide-react"

import { currentCycleMonth } from "@/lib/cycle"
import { useOrganizationStore } from "@/stores/organization-store"
import { PageHeader } from "@/components/page-header"
import { DataTable } from "@/components/dashboard/data-table"
import { RowActions } from "@/components/dashboard/row-actions"
import { LimitProgressCard } from "@/components/dashboard/limit-progress-card"
import { CostCenterFormSheet } from "@/components/forms/cost-center-form-sheet"
import { SpendingLimitFormSheet } from "@/components/forms/spending-limit-form-sheet"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { costCentersService } from "@/services/cost-centers.service"
import { categoriesService } from "@/services/categories.service"
import { spendingLimitsService, type SpendingLimitStatus } from "@/services/spending-limits.service"
import type { Category, CostCenter } from "@/types/entities"
import { COST_CENTER_TYPES } from "@/types/enums"

export default function CostCentersPage() {
  const [costCenters, setCostCenters] = useState<CostCenter[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [limits, setLimits] = useState<SpendingLimitStatus[]>([])
  const cycleStartDay = useOrganizationStore((s) => s.activeOrganization?.cycleStartDay)
  const [month, setMonth] = useState(() => currentCycleMonth(cycleStartDay))
  const [editing, setEditing] = useState<CostCenter | null>(null)

  const loadCostCenters = useCallback(async () => {
    setCostCenters(await costCentersService.findAll())
  }, [])

  const loadLimits = useCallback(async () => {
    setLimits(await spendingLimitsService.status(month))
  }, [month])

  useEffect(() => {
    let cancelled = false
    costCentersService.findAll().then((items) => { if (!cancelled) setCostCenters(items) })
    categoriesService.findAll().then((items) => { if (!cancelled) setCategories(items) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false
    spendingLimitsService.status(month).then((items) => { if (!cancelled) setLimits(items) })
    return () => { cancelled = true }
  }, [month])

  const columns = useMemo<ColumnDef<CostCenter, unknown>[]>(() => [
    {
      accessorKey: "name",
      header: "Nome",
      cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    },
    {
      accessorKey: "type",
      header: "Tipo",
      cell: ({ row }) => <span className="text-muted-foreground">{COST_CENTER_TYPES[row.original.type]}</span>,
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <RowActions
          onEdit={() => setEditing(row.original)}
          deleteConfirmMessage={`Excluir o centro "${row.original.name}"? Seus limites também serão excluídos; as transações permanecem, sem centro.`}
          onDelete={async () => {
            await costCentersService.remove(row.original.id)
            await Promise.all([loadCostCenters(), loadLimits()])
          }}
        />
      ),
    },
  ], [loadCostCenters, loadLimits])

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-8">
      <PageHeader
        title="Centros de Custo e Limites"
        description="Acompanhe gastos por pessoa, projeto ou área e defina limites mensais por centro e categoria."
        actions={<CostCenterFormSheet onSaved={loadCostCenters} />}
      />

      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Limites mensais</h2>
            <p className="text-sm text-muted-foreground">
              Contam apenas gastos já lançados; compras pendentes e pagamentos de fatura ficam de fora.
            </p>
          </div>
          <div className="flex items-end gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="limits-month" className="text-[13px] text-muted-foreground">Mês</Label>
              <Input
                id="limits-month"
                type="month"
                value={month}
                onChange={(e) => e.target.value && setMonth(e.target.value)}
                className="w-[170px]"
              />
            </div>
            <SpendingLimitFormSheet costCenters={costCenters} categories={categories} onSaved={loadLimits} />
          </div>
        </div>

        {limits.length === 0 ? (
          <div className="rounded-[24px] border border-dashed border-border/60 bg-background/50 p-12 text-center">
            <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-muted/60 text-muted-foreground">
              <Target className="size-6" />
            </div>
            <h3 className="mb-1 text-lg font-semibold">Nenhum limite definido</h3>
            <p className="text-sm text-muted-foreground">
              Crie um limite para ser avisado ao chegar a 80% e ao ultrapassar o valor do mês.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {limits.map((limit) => (
              <LimitProgressCard
                key={limit.id}
                limit={limit}
                onDelete={async () => { await spendingLimitsService.remove(limit.id); await loadLimits() }}
              />
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">Centros de custo</h2>
        <DataTable
          columns={columns}
          data={costCenters}
          emptyMessage="Nenhum centro de custos cadastrado"
          searchKey="name"
          searchPlaceholder="Buscar centro..."
        />
      </section>

      <CostCenterFormSheet
        initialData={editing}
        open={!!editing}
        onOpenChange={(open) => !open && setEditing(null)}
        onSaved={loadCostCenters}
      />
    </div>
  )
}
