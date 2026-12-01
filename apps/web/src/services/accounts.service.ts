import type { Account } from '@/types/entities'
import type { CreateAccountDto, UpdateAccountDto } from '@/types/dto'
import { api } from '@/lib/api'

const toNumberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** Prisma Decimals chegam como string: normaliza os campos numéricos do cartão. */
function normalizeAccount(account: Account): Account {
  return {
    ...account,
    initialBalance: Number(account.initialBalance) || 0,
    runtimeBalance:
      account.runtimeBalance === undefined || account.runtimeBalance === null
        ? undefined
        : Number(account.runtimeBalance) || 0,
    creditLimit: toNumberOrNull(account.creditLimit),
    availableCreditLimit: toNumberOrNull(account.availableCreditLimit),
    minimumPayment: toNumberOrNull(account.minimumPayment),
  }
}

export const accountsService = {
  findAll: async (): Promise<Account[]> => {
    const resp = await api.get<Account[]>('/accounts')
    return Array.isArray(resp.data) ? resp.data.map(normalizeAccount) : []
  },

  findOne: async (id: string): Promise<Account> => {
    const resp = await api.get<Account>(`/accounts/${id}`)
    return normalizeAccount(resp.data)
  },

  create: async (dto: CreateAccountDto): Promise<Account> => {
    const resp = await api.post<Account>('/accounts', dto)
    return resp.data
  },

  update: async (id: string, dto: UpdateAccountDto): Promise<Account> => {
    const resp = await api.patch<Account>(`/accounts/${id}`, dto)
    return resp.data
  },

  remove: async (id: string): Promise<void> => {
    await api.delete(`/accounts/${id}`)
  },

  /** Soma de todos os saldos dinâmicos */
  getTotalBalance: async (): Promise<number> => {
    const list = await accountsService.findAll()
    return list.reduce((sum, acc) => sum + (Number(acc.runtimeBalance ?? acc.initialBalance) || 0), 0)
  },
}
