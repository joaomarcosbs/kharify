import { api } from '@/lib/api'

export type RecurringDirection = 'entrada' | 'saida'

export interface RecurringSuggestion {
  key: string
  type: RecurringDirection
  description: string
  /** fixed = mesmo valor todo mês; variable = oscila até ±30%. */
  kind: 'fixed' | 'variable'
  expectedAmount: number
  dayOfMonth: number
  occurrences: number
  lastDate: string
  nextDate: string
  /** Visto nos últimos ~45 dias; falso sugere que parou (cancelada). */
  active: boolean
  /** Despesa de valor fixo: o que se costuma chamar de assinatura. */
  isSubscription: boolean
  categoryId: string | null
  categoryName: string | null
  status: 'suggested' | 'dismissed'
  /** Presente quando descartada: use em restore() para trazê-la de volta. */
  dismissalId: string | null
}

type Target = Pick<RecurringSuggestion, 'key' | 'type'>

export const recurringService = {
  /** Sugestões de contas fixas detectadas no histórico e ainda não cadastradas. */
  findAll: async (type: RecurringDirection, includeDismissed = false): Promise<RecurringSuggestion[]> => {
    const resp = await api.get<RecurringSuggestion[]>('/recurring', {
      params: { type, ...(includeDismissed ? { includeDismissed: 'true' } : {}) },
    })
    return Array.isArray(resp.data) ? resp.data : []
  },

  /** Cadastra a sugestão como conta fixa mensal. */
  confirm: async ({ key, type }: Target): Promise<void> => {
    await api.post('/recurring/confirm', { key, type })
  },

  dismiss: async ({ key, type }: Target): Promise<void> => {
    await api.post('/recurring/dismiss', { key, type })
  },

  restore: async (dismissalId: string): Promise<void> => {
    await api.delete(`/recurring/${dismissalId}`)
  },
}
