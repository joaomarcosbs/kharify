import type { Account } from "@/types/entities"

/** 'MASTERCARD' -> 'Mastercard' */
const titleCase = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).toLowerCase()

/** Ex.: 'Mastercard · Black · ••••1234'. Cartões manuais sem metadados devolvem ''. */
export function cardSubtitle(account: Account): string {
  const parts = [
    account.cardBrand ? titleCase(account.cardBrand) : null,
    account.cardLevel ? titleCase(account.cardLevel) : null,
    account.cardLast4 ? `••••${account.cardLast4}` : null,
  ].filter(Boolean)
  return parts.join(" · ")
}

/** Dívida atual do cartão: o saldo é negativo quando se deve dinheiro. */
export function cardDebt(account: Account): number {
  const balance = Number(account.runtimeBalance ?? account.initialBalance ?? 0) || 0
  return Math.max(0, -balance)
}

export interface CardUsage {
  used: number
  limit: number | null
  available: number | null
  /** 0-100, ou null quando o limite é desconhecido. */
  percent: number | null
}

export function cardUsage(account: Account): CardUsage {
  const limit = account.creditLimit ?? null
  const available = account.availableCreditLimit ?? null
  const used = limit !== null && available !== null ? Math.max(0, limit - available) : cardDebt(account)
  const percent = limit !== null && limit > 0 ? Math.min(100, (used / limit) * 100) : null
  return { used, limit, available, percent }
}
