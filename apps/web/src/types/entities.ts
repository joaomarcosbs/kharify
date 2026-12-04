import type {
  AuthProvider,
  OrganizationType,
  UserRole,
  AccountType,
  CategoryKind,
  CategoryGroupType,
  CostCenterType,
  BillType,
  BillStatus,
  BillRecurrence,
  TransactionType,
  TransactionOrigin,
  DebtStatus,
  SimulationType,
} from './enums'

// ============================================
// ENTITIES — Espelham os retornos da API NestJS
// ============================================

export interface User {
  id: string
  name: string
  email: string
  provider: AuthProvider
  googleId?: string | null
  facebookId?: string | null
  appleId?: string | null
  createdAt: string
}

export interface Organization {
  id: string
  name: string
  type: OrganizationType
  createdAt: string
}

export interface UserOrganizationRole {
  userId: string
  organizationId: string
  role: UserRole
}

export interface Account {
  id: string
  organizationId: string
  name: string
  type: AccountType
  initialBalance: number
  initialBalanceDate: string
  runtimeBalance?: number
  pluggyAccountId?: string | null
  pluggyItemId?: string | null
  createdAt?: string | null
  // Cartões de crédito (opcionais; contas manuais não têm esses dados)
  creditLimit?: number | null
  availableCreditLimit?: number | null
  billDueDate?: string | null
  minimumPayment?: number | null
  cardBrand?: string | null
  cardLevel?: string | null
  cardLast4?: string | null
}

export interface Category {
  id: string
  organizationId: string
  name: string
  kind: CategoryKind
  groupType: CategoryGroupType
  createdAt: string
}

export interface CategoryRule {
  id: string
  organizationId: string
  /** Trecho que a descrição da transação deve conter (sem diferenciar acentos/maiúsculas). */
  pattern: string
  categoryId: string
  costCenterId?: string | null
  transactionType?: 'entrada' | 'saida' | null
  createdAt: string
}

export interface CostCenter {
  id: string
  organizationId: string
  name: string
  type: CostCenterType
  createdAt: string
}

export interface Bill {
  id: string
  organizationId: string
  type: BillType
  accountId?: string | null
  categoryId?: string | null
  costCenterId?: string | null
  amount: number
  dueDate: string
  status: BillStatus
  recurrence: BillRecurrence
  description?: string | null
  createdAt: string
  updatedAt: string
  // Relações expandidas (quando incluídas pelo service)
  account?: Account | null
  category?: Category | null
  costCenter?: CostCenter | null
}

export interface Transaction {
  id: string
  organizationId: string
  type: TransactionType
  accountId: string
  accountIdDest?: string | null
  categoryId?: string | null
  costCenterId?: string | null
  billId?: string | null
  debtId?: string | null
  amount: number
  date: string
  description?: string | null
  origin: TransactionOrigin
  pluggyTransactionId?: string | null
  /** Fatura do cartão a que a compra pertence ('YYYY-MM'). */
  invoiceMonth?: string | null
  installmentNumber?: number | null
  installmentTotal?: number | null
  /** Pagamento de fatura de cartão: movimentação interna, não é gasto. */
  isCardPayment?: boolean
  /** Ainda não lançada pelo banco: aparece nas listas e faturas, mas não entra em saldos nem relatórios. */
  isPending?: boolean
  /** Categoria classificada pelo Pluggy (mantida mesmo se você recategorizar). */
  pluggyCategory?: string | null
  createdAt: string
  // Relações expandidas
  account?: Account | null
  accountDest?: Account | null
  category?: Category | null
  costCenter?: CostCenter | null
}

export interface Debt {
  id: string
  organizationId: string
  name: string
  accountId?: string | null
  originalAmount: number
  interestRateMonth?: number | null
  totalInstallments?: number | null
  installmentAmount?: number | null
  startDate: string
  status: DebtStatus
  currentBalance: number
  createdAt: string
  updatedAt: string
  // Relação expandida
  account?: Account | null
}

export interface AmortizationRow {
  monthIndex: number
  paymentAmount: number
  interestPaid: number
  principalPaid: number
  remainingBalance: number
}

export interface SimulationResult {
  simulationType: SimulationType
  rows: AmortizationRow[]
  totalPaid: number
  totalInterest: number
  months: number
}

export interface PluggyItem {
  id: string
  organizationId: string
  pluggyItemId: string
  connectorId: number
  connectorName: string
  status: string
  lastSyncedAt: string
  createdAt: string
  accounts?: Account[]
}

