"use client"

import { useEffect, useState } from "react"
import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import * as z from "zod"
import { Plus, Save } from "lucide-react"

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { FieldError } from "@/components/ui/field"
import type { Category, CostCenter } from "@/types/entities"
import { costCentersService } from "@/services/cost-centers.service"
import { categoryRulesService } from "@/services/category-rules.service"

const ANY = "qualquer"
const NONE = "__none__"
const TYPE_LABELS: Record<string, string> = {
  [ANY]: "Entradas e saídas",
  entrada: "Só entradas",
  saida: "Só saídas",
}

const schema = z.object({
  pattern: z.string().trim().min(2, "Informe ao menos 2 caracteres."),
  categoryId: z.string().min(1, "Selecione uma categoria."),
  costCenterId: z.string().optional(),
  transactionType: z.string(),
})

type FormValues = z.infer<typeof schema>

interface CategoryRuleFormSheetProps {
  categories: Category[]
  /** Chamado após criar; recebe quantas transações foram categorizadas pela nova regra. */
  onRuleSaved?: (categorized: number) => void
}

export function CategoryRuleFormSheet({ categories, onRuleSaved }: CategoryRuleFormSheetProps) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [costCenters, setCostCenters] = useState<CostCenter[]>([])

  const { register, handleSubmit, control, reset, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { pattern: "", categoryId: "", costCenterId: "", transactionType: ANY },
  })

  useEffect(() => {
    if (open) {
      reset({ pattern: "", categoryId: "", costCenterId: "", transactionType: ANY })
      setError(null)
      costCentersService.findAll().then(setCostCenters)
    }
  }, [open, reset])

  const processForm = async (data: FormValues) => {
    try {
      const created = await categoryRulesService.create({
        pattern: data.pattern,
        categoryId: data.categoryId,
        costCenterId: data.costCenterId || undefined,
        transactionType: data.transactionType === ANY ? undefined : (data.transactionType as "entrada" | "saida"),
      })
      setOpen(false)
      onRuleSaved?.(created.categorized)
    } catch {
      setError("Não foi possível criar a regra. Tente novamente.")
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button className="rounded-xl gap-2" />}>
        <Plus className="size-4" />
        Nova Regra
      </SheetTrigger>
      <SheetContent className="sm:max-w-[440px] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Nova Regra</SheetTitle>
          <SheetDescription>
            Transações sem categoria cuja descrição contenha o texto abaixo recebem a categoria escolhida.
            Se escolher um centro de custos, ele também é aplicado às transações que não tenham um.
            Categorias e centros que você já definiu nunca são alterados.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit(processForm)} className="flex flex-col gap-5 mt-6 w-full">
          <div className="flex flex-col gap-2">
            <Label htmlFor="rule-pattern">A descrição contém *</Label>
            <Input id="rule-pattern" placeholder="Ex: uber, padaria, netflix" {...register("pattern")} aria-invalid={!!errors.pattern} />
            {errors.pattern && <FieldError errors={[errors.pattern]} />}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="rule-category">Categoria *</Label>
            <Controller
              control={control}
              name="categoryId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="rule-category" aria-invalid={!!errors.categoryId}>
                    <SelectValue>
                      {categories.find((c) => c.id === field.value)?.name ?? "Selecione..."}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.categoryId && <FieldError errors={[errors.categoryId]} />}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="rule-cost-center">Centro de custos</Label>
            <Controller
              control={control}
              name="costCenterId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
                  <SelectTrigger id="rule-cost-center">
                    <SelectValue>
                      {costCenters.find((c) => c.id === field.value)?.name ?? "Opcional"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Nenhum</SelectItem>
                    {costCenters.map((cc) => (
                      <SelectItem key={cc.id} value={cc.id}>{cc.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="rule-type">Aplicar a</Label>
            <Controller
              control={control}
              name="transactionType"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="rule-type">
                    <SelectValue>{TYPE_LABELS[field.value]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(TYPE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <Button type="submit" disabled={isSubmitting} className="rounded-xl gap-2 mt-4">
            <Save className="size-4" />
            Criar Regra
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  )
}
