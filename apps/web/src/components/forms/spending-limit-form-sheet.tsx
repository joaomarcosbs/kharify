"use client"

import { useEffect, useState } from "react"
import { useForm, Controller } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import * as z from "zod"
import { Plus, Save } from "lucide-react"
import axios from "axios"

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
import { spendingLimitsService } from "@/services/spending-limits.service"

const NONE = "nenhum"

const schema = z
  .object({
    costCenterId: z.string(),
    categoryId: z.string(),
    monthlyAmount: z
      .string()
      .refine((v) => Number(v.replace(",", ".")) > 0, "Informe um valor maior que zero."),
  })
  .refine((v) => v.costCenterId !== NONE || v.categoryId !== NONE, {
    message: "Escolha um centro de custos, uma categoria ou ambos.",
    path: ["costCenterId"],
  })

type FormValues = z.infer<typeof schema>

interface SpendingLimitFormSheetProps {
  costCenters: CostCenter[]
  categories: Category[]
  onSaved?: () => void
}

export function SpendingLimitFormSheet({ costCenters, categories, onSaved }: SpendingLimitFormSheetProps) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const expenseCategories = categories.filter((c) => c.kind === "despesa")

  const { register, handleSubmit, control, reset, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { costCenterId: NONE, categoryId: NONE, monthlyAmount: "" },
  })

  useEffect(() => {
    if (open) {
      reset({ costCenterId: NONE, categoryId: NONE, monthlyAmount: "" })
      setError(null)
    }
  }, [open, reset])

  const processForm = async (data: FormValues) => {
    try {
      await spendingLimitsService.create({
        costCenterId: data.costCenterId === NONE ? undefined : data.costCenterId,
        categoryId: data.categoryId === NONE ? undefined : data.categoryId,
        monthlyAmount: Number(data.monthlyAmount.replace(",", ".")),
      })
      setOpen(false)
      onSaved?.()
    } catch (err) {
      const apiMessage = axios.isAxiosError(err) ? err.response?.data?.message : null
      setError(typeof apiMessage === "string" ? apiMessage : "Não foi possível criar o limite.")
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button className="rounded-xl gap-2" />}>
        <Plus className="size-4" />
        Novo Limite
      </SheetTrigger>
      <SheetContent className="sm:max-w-[440px] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Novo Limite Mensal</SheetTitle>
          <SheetDescription>
            Limite de gastos por mês para um centro de custos, uma categoria, ou os dois juntos
            (ex.: João gasta no máximo R$ 400 em Lazer).
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit(processForm)} className="flex flex-col gap-5 mt-6 w-full">
          <div className="flex flex-col gap-2">
            <Label htmlFor="limit-cc">Centro de custos</Label>
            <Controller
              control={control}
              name="costCenterId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="limit-cc" aria-invalid={!!errors.costCenterId}>
                    <SelectValue>
                      {field.value === NONE ? "Todos" : costCenters.find((c) => c.id === field.value)?.name}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Todos</SelectItem>
                    {costCenters.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.costCenterId && <FieldError errors={[errors.costCenterId]} />}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="limit-category">Categoria</Label>
            <Controller
              control={control}
              name="categoryId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="limit-category">
                    <SelectValue>
                      {field.value === NONE ? "Todas" : categories.find((c) => c.id === field.value)?.name}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Todas</SelectItem>
                    {expenseCategories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="limit-amount">Limite mensal (R$) *</Label>
            <Input
              id="limit-amount"
              inputMode="decimal"
              placeholder="0,00"
              {...register("monthlyAmount")}
              aria-invalid={!!errors.monthlyAmount}
            />
            {errors.monthlyAmount && <FieldError errors={[errors.monthlyAmount]} />}
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <Button type="submit" disabled={isSubmitting} className="rounded-xl gap-2 mt-4">
            <Save className="size-4" />
            Criar Limite
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  )
}
