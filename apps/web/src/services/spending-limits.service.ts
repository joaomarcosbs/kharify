import { api } from '@/lib/api'

export type LimitState = 'ok' | 'warning' | 'exceeded'

export interface SpendingLimitStatus {
  id: string
  costCenterId: string | null
  costCenterName: string | null
  categoryId: string | null
  categoryName: string | null
  spent: number
  limit: number
  /** Negativo quando o limite foi ultrapassado. */
  remaining: number
  percent: number
  state: LimitState
}

export interface CreateSpendingLimitDto {
  costCenterId?: string
  categoryId?: string
  monthlyAmount: number
}

export const spendingLimitsService = {
  /** Limites com o gasto do mês (YYYY-MM; padrão: mês atual). */
  status: async (month?: string): Promise<SpendingLimitStatus[]> => {
    const resp = await api.get<SpendingLimitStatus[]>('/spending-limits', {
      params: month ? { month } : undefined,
    })
    return Array.isArray(resp.data) ? resp.data : []
  },

  create: async (dto: CreateSpendingLimitDto): Promise<void> => {
    await api.post('/spending-limits', dto)
  },

  update: async (id: string, monthlyAmount: number): Promise<void> => {
    await api.patch(`/spending-limits/${id}`, { monthlyAmount })
  },

  remove: async (id: string): Promise<void> => {
    await api.delete(`/spending-limits/${id}`)
  },
}
