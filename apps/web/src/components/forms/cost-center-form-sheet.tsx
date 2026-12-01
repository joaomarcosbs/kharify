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
import { COST_CENTER_TYPES } from "@/types/enums"
import type { CostCenterType } from "@/types/enums"
import type { CostCenter } from "@/types/entities"
import { costCentersService } from "@/services/cost-centers.service"

const schema = z.object({
  name: z.string().trim().min(1, "O nome é obrigatório."),
  type: z.custom<CostCenterType>(
    (value) => ["pessoa", "projeto", "area"].includes(value as string),
    { message: "Selecione o tipo." },
  ),
})

type FormValues = z.infer<typeof schema>

interface CostCenterFormSheetProps {
  initialData?: CostCenter | null
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onSaved?: () => void
}

export function CostCenterFormSheet({ initialData, open: controlledOpen, onOpenChange, onSaved }: CostCenterFormSheetProps) {
  const [internalOpen, setInternalOpen] = useState(false)
  const isControlled = controlledOpen !== undefined
  const open = isControlled ? controlledOpen : internalOpen
  const setOpen = (value: boolean) => (isControlled ? onOpenChange?.(value) : setInternalOpen(value))
  const [error, setError] = useState<string | null>(null)

  const { register, handleSubmit, control, reset, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { name: "", type: "pessoa" },
  })

  useEffect(() => {
    reset(initialData ? { name: initialData.name, type: initialData.type } : { name: "", type: "pessoa" })
    setError(null)
  }, [initialData, open, reset])

  const processForm = async (data: FormValues) => {
    try {
      if (initialData) await costCentersService.update(initialData.id, data)
      else await costCentersService.create(data)
      setOpen(false)
      onSaved?.()
    } catch {
      setError("Não foi possível salvar o centro de custos.")
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {!isControlled && (
        <SheetTrigger render={<Button className="rounded-xl gap-2" />}>
          <Plus className="size-4" />
          Novo Centro
        </SheetTrigger>
      )}
      <SheetContent className="sm:max-w-[440px] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{initialData ? "Editar Centro de Custos" : "Novo Centro de Custos"}</SheetTitle>
          <SheetDescription>
            Agrupe gastos por pessoa, projeto ou área e acompanhe-os com limites mensais.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit(processForm)} className="flex flex-col gap-5 mt-6 w-full">
          <div className="flex flex-col gap-2">
            <Label htmlFor="cc-name">Nome *</Label>
            <Input id="cc-name" placeholder="Ex: Casa, João, Reforma" {...register("name")} aria-invalid={!!errors.name} />
            {errors.name && <FieldError errors={[errors.name]} />}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="cc-type">Tipo *</Label>
            <Controller
              control={control}
              name="type"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="cc-type" aria-invalid={!!errors.type}>
                    <SelectValue>{field.value ? COST_CENTER_TYPES[field.value] : "Selecione..."}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(COST_CENTER_TYPES).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.type && <FieldError errors={[errors.type]} />}
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <Button type="submit" disabled={isSubmitting} className="rounded-xl gap-2 mt-4">
            <Save className="size-4" />
            {initialData ? "Salvar Alterações" : "Criar Centro"}
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  )
}
