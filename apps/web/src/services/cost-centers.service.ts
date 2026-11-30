import type { CostCenter } from '@/types/entities'
import type { CostCenterType } from '@/types/enums'
import { api } from '@/lib/api'

export interface CostCenterDto {
  name: string
  type: CostCenterType
}

export const costCentersService = {
  findAll: async (): Promise<CostCenter[]> => {
    const resp = await api.get<CostCenter[]>('/cost-centers')
    return Array.isArray(resp.data) ? resp.data : []
  },

  create: async (dto: CostCenterDto): Promise<CostCenter> => {
    const resp = await api.post<CostCenter>('/cost-centers', dto)
    return resp.data
  },

  update: async (id: string, dto: Partial<CostCenterDto>): Promise<CostCenter> => {
    const resp = await api.patch<CostCenter>(`/cost-centers/${id}`, dto)
    return resp.data
  },

  remove: async (id: string): Promise<void> => {
    await api.delete(`/cost-centers/${id}`)
  },
}
