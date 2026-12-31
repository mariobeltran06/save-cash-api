import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

export enum BankType {
  Bank = 'bank',
  /** "Banco cooperativo" or a savings cooperative with members only. */
  Cooperative = 'cooperative',
  /** "Sociedad de ahorro y crédito". */
  SavingsAndLoan = 'savings_and_loan',
  /** "Caja de crédito", of the FEDECRÉDITO system. */
  CreditUnion = 'credit_union',
}

/** Where people in El Salvador can have money. It changes by migrations. */
@Entity('banks')
@Index(['name', 'id'])
export class Bank {
  /** A readable code that never changes, such as `banco-agricola`. */
  @PrimaryColumn({ type: 'varchar', length: 50 })
  id!: string;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ type: 'enum', enum: BankType, enumName: 'bank_type' })
  type!: BankType;
}
