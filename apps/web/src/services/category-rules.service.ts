import type { CategoryRule } from '@/types/entities'
import { api } from '@/lib/api'

export interface CreateCategoryRuleDto {
  pattern: string
  categoryId: string
  costCenterId?: string
  transactionType?: 'entrada' | 'saida'
}

export const categoryRulesService = {
  findAll: async (): Promise<CategoryRule[]> => {
    const resp = await api.get<CategoryRule[]>('/category-rules')
    return Array.isArray(resp.data) ? resp.data : []
  },

  /** Cria a regra e já a aplica às transações sem categoria. */
  create: async (dto: CreateCategoryRuleDto): Promise<CategoryRule & { categorized: number }> => {
    const resp = await api.post<CategoryRule & { categorized: number }>('/category-rules', dto)
    return resp.data
  },

  /** Categoriza todas as transações que ainda não têm categoria. */
  apply: async (): Promise<number> => {
    const resp = await api.post<{ categorized: number }>('/category-rules/apply')
    return resp.data.categorized
  },

  remove: async (id: string): Promise<void> => {
    await api.delete(`/category-rules/${id}`)
  },
}
