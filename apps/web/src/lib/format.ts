/**
 * Formata um número como moeda brasileira (BRL)
 */
export function formatCurrency(value: number): string {
  const safe = Number.isFinite(value) ? value : 0
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(safe)
}


/**
 * Converte a entrada em Date, devolvendo null quando ausente ou inválida.
 * Intl.DateTimeFormat#format lança RangeError com datas inválidas, o que derrubava telas inteiras.
 */
function parseDate(value?: string | null): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function isCalendarDate(value?: string | null): boolean {
  return /^\d{4}-\d{2}-\d{2}(T00:00:00(\.0+)?Z)?$/.test(value ?? '')
}

/**
 * Formata uma data ISO para formato brasileiro
 */
export function formatDate(dateStr?: string | null): string {
  const date = parseDate(dateStr)
  if (!date) return '—'
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    // Datas de calendário (coluna @db.Date) chegam como 'YYYY-MM-DD' ou meia-noite UTC:
    // formatadas no fuso local apareceriam um dia antes no Brasil.
    ...(isCalendarDate(dateStr) ? { timeZone: 'UTC' } : {}),
  }).format(date)
}

/** Formata 'YYYY-MM' como 'novembro de 2026'. */
export function formatMonthYear(month?: string | null): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month ?? '')
  if (!match) return '—'
  const label = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)))
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/**
 * Formata uma data ISO para formato brasileiro com hora
 */
export function formatDateTime(dateStr?: string | null): string {
  const date = parseDate(dateStr)
  if (!date) return '—'
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

/**
 * Formata porcentagem
 */
export function formatPercent(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'percent',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}
