/**
 * Pure mapping rules between Pluggy payloads and Kharify's model. No I/O, so it is
 * fully unit-tested (see test/modules/cashflow/domain/pluggy-mapping.spec.ts).
 */

export interface PluggyCreditData {
  brand?: string | null;
  level?: string | null;
  creditLimit?: number | null;
  availableCreditLimit?: number | null;
  balanceDueDate?: string | null;
  minimumPayment?: number | null;
}

export interface PluggyAccountLike {
  id: string;
  type?: string;
  subtype?: string;
  name?: string | null;
  marketingName?: string | null;
  number?: string | null;
  creditData?: PluggyCreditData | null;
}

export interface PluggyTransactionLike {
  id: string;
  type: string; // DEBIT | CREDIT
  amount: number;
  date: string;
  description?: string | null;
  descriptionRaw?: string | null;
  status?: string;
  operationType?: string | null;
  category?: string | null;
  categoryTranslated?: string | null;
  creditCardMetadata?: {
    billForecastDate?: string | null;
    installmentNumber?: number | null;
    totalInstallments?: number | null;
  } | null;
}

const titleCase = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();

export function isCreditAccount(acc: PluggyAccountLike): boolean {
  return acc.type === 'CREDIT' || acc.subtype === 'CREDIT_CARD';
}

/** "Mastercard Black ••••1234"; falls back to the name Pluggy gives the account. */
export function cardAccountName(acc: PluggyAccountLike): string {
  const brand = acc.creditData?.brand ? titleCase(acc.creditData.brand) : '';
  if (!brand) return acc.marketingName || acc.name || 'Cartão de crédito';

  const level = acc.creditData?.level
    ? ` ${titleCase(acc.creditData.level)}`
    : '';
  const last4 = acc.number ? ` ••••${acc.number.slice(-4)}` : '';
  return `${brand}${level}${last4}`;
}

export function bankAccountName(
  acc: PluggyAccountLike,
  connectorName: string,
): string {
  return (
    acc.marketingName ||
    acc.name ||
    `${connectorName} ${acc.number || ''}`.trim()
  );
}

/**
 * Keeps names the user edited: the account is only renamed when it has no name yet or
 * still carries the raw name Pluggy gave it (i.e. nobody changed it).
 */
export function resolveAccountName(
  currentName: string | null | undefined,
  acc: PluggyAccountLike,
  desiredName: string,
): string {
  if (!currentName) return desiredName;
  if (acc.name && currentName === acc.name) return desiredName;
  return currentName;
}

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

export function cardAccountFields(acc: PluggyAccountLike) {
  const credit = acc.creditData;
  const due = credit?.balanceDueDate ? new Date(credit.balanceDueDate) : null;
  return {
    creditLimit: num(credit?.creditLimit),
    availableCreditLimit: num(credit?.availableCreditLimit),
    billDueDate: due && !Number.isNaN(due.getTime()) ? due : null,
    minimumPayment: num(credit?.minimumPayment),
    cardBrand: credit?.brand ?? null,
    cardLevel: credit?.level ?? null,
    cardLast4: acc.number ? acc.number.slice(-4) : null,
  };
}

/** Invoice month ("AAAA-MM") and installments of a credit card purchase. */
export function cardTransactionFields(tx: PluggyTransactionLike) {
  const meta = tx.creditCardMetadata;
  const forecast = meta?.billForecastDate ?? '';
  const month = /^\d{4}-\d{2}/.test(forecast) ? forecast.slice(0, 7) : null;
  return {
    invoiceMonth: month,
    installmentNumber: num(meta?.installmentNumber),
    installmentTotal: num(meta?.totalInstallments),
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const INVOICE_PAYMENT_DESCRIPTION = /pagamento\s+de\s+fatura/i;

/**
 * Finds the ids of credit card invoice payments, on both sides:
 *  - the credit received on the card (Pluggy marks it operationType PAGAMENTO_FATURA);
 *  - the matching debit on a bank account (same amount, up to 3 days apart, each debit
 *    used once), or a debit whose description says "pagamento de fatura".
 * Both rows are internal money movement, so reports must not count them as spending.
 */
export function detectCardPaymentIds(
  accounts: Array<{
    account: PluggyAccountLike;
    transactions: PluggyTransactionLike[];
  }>,
): Set<string> {
  const ids = new Set<string>();

  const cardPayments = accounts
    .filter((a) => isCreditAccount(a.account))
    .flatMap((a) => a.transactions)
    .filter((t) => t.operationType === 'PAGAMENTO_FATURA');
  cardPayments.forEach((t) => ids.add(t.id));

  const bankDebits = accounts
    .filter((a) => !isCreditAccount(a.account))
    .flatMap((a) => a.transactions)
    .filter((t) => t.type === 'DEBIT');

  const used = new Set<string>();
  for (const payment of cardPayments) {
    const amount = Math.abs(payment.amount);
    const when = new Date(payment.date).getTime();
    const match = bankDebits.find(
      (debit) =>
        !used.has(debit.id) &&
        Math.abs(Math.abs(debit.amount) - amount) < 0.01 &&
        Math.abs(new Date(debit.date).getTime() - when) <= 3 * DAY_MS,
    );
    if (match) {
      used.add(match.id);
      ids.add(match.id);
    }
  }

  for (const debit of bankDebits) {
    const text = `${debit.description ?? ''} ${debit.descriptionRaw ?? ''}`;
    if (INVOICE_PAYMENT_DESCRIPTION.test(text)) ids.add(debit.id);
  }

  return ids;
}

/** Pluggy's category for a transaction, preferring the pt-BR label. */
export function pluggyCategoryOf(tx: PluggyTransactionLike): string | null {
  const value = (tx.categoryTranslated || tx.category || '').trim();
  return value ? value.slice(0, 80) : null;
}
