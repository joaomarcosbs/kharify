import type { Transaction } from '@/types/entities'
import type { CreateTransactionDto, UpdateTransactionDto } from '@/types/dto'
import { api } from '@/lib/api'

export interface TransactionFilters {
  /** Maximum number of rows (newest first). */
  limit?: number
  /** Only transactions that leave from or arrive at this account. */
  accountId?: string
  /** Case-insensitive search in the description. */
  q?: string
  /** Budget month "YYYY-MM" (uses the organization's cycle start day). */
  month?: string
}

export interface TransactionMonth {
  month: string
  count: number
}

export const transactionsService = {
  /** Budget months that have transactions, newest first. */
  getMonths: async (): Promise<TransactionMonth[]> => {
    const resp = await api.get<TransactionMonth[]>('/transactions/months')
    return Array.isArray(resp.data) ? resp.data : []
  },

  findAll: async (filters: TransactionFilters = {}): Promise<Transaction[]> => {
    const resp = await api.get<Transaction[]>('/transactions', { params: filters })
    const list = Array.isArray(resp.data) ? resp.data : []
    return list
      .map((transaction) => ({
        ...transaction,
        amount: Number(transaction.amount),
        installmentNumber:
          transaction.installmentNumber == null ? null : Number(transaction.installmentNumber),
        installmentTotal:
          transaction.installmentTotal == null ? null : Number(transaction.installmentTotal),
        isCardPayment: Boolean(transaction.isCardPayment),
      }))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
  },

  create: async (dto: CreateTransactionDto): Promise<Transaction> => {
    const resp = await api.post<Transaction>('/transactions', dto)
    return resp.data
  },

  update: async (id: string, dto: UpdateTransactionDto): Promise<Transaction> => {
    const resp = await api.patch<Transaction>(`/transactions/${id}`, dto)
    return resp.data
  },

  remove: async (id: string): Promise<void> => {
    await api.delete(`/transactions/${id}`)
  },

  /** Soma de entradas do mês atual */
  getMonthlyIncome: async (): Promise<number> => {
    const list = await transactionsService.findAll()
    const now = new Date()
    return list
      .filter((t) => t.type === 'entrada' && new Date(t.date).getMonth() === now.getMonth() && new Date(t.date).getFullYear() === now.getFullYear())
      .reduce((sum, t) => sum + Number(t.amount), 0)
  },

  /** Soma de saídas do mês atual */
  getMonthlyExpenses: async (): Promise<number> => {
    const list = await transactionsService.findAll()
    const now = new Date()
    return list
      .filter((t) => t.type === 'saida' && new Date(t.date).getMonth() === now.getMonth() && new Date(t.date).getFullYear() === now.getFullYear())
      .reduce((sum, t) => sum + Number(t.amount), 0)
  },

  /** Últimas N transações */
  getRecent: async (limit: number = 5): Promise<Transaction[]> => {
    return transactionsService.findAll({ limit })
  },
}
