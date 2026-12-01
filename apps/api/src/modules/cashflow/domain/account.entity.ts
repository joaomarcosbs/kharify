export type AccountType = 'conta' | 'carteira' | 'cartao' | 'corretora';

/** Credit card details; every field is null for accounts that are not Open Finance cards. */
export interface CardDetails {
  creditLimit: number | null;
  availableCreditLimit: number | null;
  billDueDate: Date | null;
  minimumPayment: number | null;
  cardBrand: string | null;
  cardLevel: string | null;
  cardLast4: string | null;
}

export class Account {
  public creditLimit: number | null = null;
  public availableCreditLimit: number | null = null;
  public billDueDate: Date | null = null;
  public minimumPayment: number | null = null;
  public cardBrand: string | null = null;
  public cardLevel: string | null = null;
  public cardLast4: string | null = null;

  constructor(
    public readonly id: string,
    public name: string,
    public type: AccountType,
    public readonly initialBalance: number,
    public readonly initialBalanceDate: Date,
    public runtimeBalance?: number, // Calculated explicitly by the service
    public readonly createdAt?: Date,
  ) {}

  public setRuntimeBalance(balance: number) {
    this.runtimeBalance = balance;
  }

  public setCardDetails(details: CardDetails) {
    Object.assign(this, details);
  }
}
