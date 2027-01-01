import { ApiProperty, OmitType } from '@nestjs/swagger';
import { BankSummaryDto } from '../../banks/dto/bank-response.dto.js';
import type { SavingsSums } from '../../savings/accounts.service.js';
import { SavingsAccountResponseDto } from '../../savings/dto/savings-account-response.dto.js';
import { SavingsAccount } from '../../savings/savings-account.entity.js';
import { AccountType } from '../../savings/savings-enums.js';
import { BANK_ACCOUNT_TYPE } from './bank-account-type.js';

export class BankAccountResponseDto extends OmitType(
  SavingsAccountResponseDto,
  [
    'name',
    'balance',
    'initialBalance',
    'interestEarned',
    'interestRate',
    'interestPeriod',
    'estimatedMonthlyInterest',
    'description',
  ],
) {
  @ApiProperty({
    description:
      '`checking` si es una cuenta corriente, `simplified` si es una cuenta simplificada',
    ...BANK_ACCOUNT_TYPE,
    example: AccountType.Checking,
  })
  type!: AccountType;

  @ApiProperty({
    description: 'El nombre que le puso el usuario',
    example: 'Cuenta de la planilla',
  })
  name!: string;

  @ApiProperty({
    description:
      'Lo que tienes hoy en la cuenta, en dólares (USD), como texto con 2 decimales. Los movimientos con fecha futura cuentan al llegar su día',
    example: '800.00',
  })
  balance!: string;

  @ApiProperty({
    description: 'Lo que ya tenías al llegar a `date`, en dólares (USD)',
    example: '350.00',
  })
  initialBalance!: string;

  @ApiProperty({
    description: 'Si `initialBalance` suma al balance del mes de `date`',
    example: true,
  })
  countsInitialBalance!: boolean;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Donde me depositan el sueldo',
  })
  description!: string | null;

  static from(
    account: SavingsAccount,
    { balance }: SavingsSums,
  ): BankAccountResponseDto {
    return {
      id: account.id,
      type: account.type,
      bank: { id: account.bank.id, name: account.bank.name },
      name: account.name,
      lastFourDigits: account.lastFourDigits,
      balance,
      initialBalance: account.initialBalance,
      countsInitialBalance: account.countsInitialBalance,
      date: account.date,
      status: account.status,
      description: account.description,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
    };
  }
}

export class BankMoneyDto {
  @ApiProperty({ description: 'El banco', type: BankSummaryDto })
  bank!: BankSummaryDto;

  @ApiProperty({
    description:
      'Lo que tienes hoy entre tus cuentas corrientes y simplificadas de ese banco, en dólares (USD)',
    example: '800.00',
  })
  balance!: string;
}

export class BankAccountsSummaryDto {
  @ApiProperty({
    description:
      'Lo que tienes hoy en todas tus cuentas corrientes y simplificadas, en dólares (USD). No incluye los ahorros',
    example: '1050.00',
  })
  total!: string;

  @ApiProperty({
    description:
      'Lo que tienes en cada banco, de mayor a menor. Juntos suman `total`',
    type: [BankMoneyDto],
  })
  banks!: BankMoneyDto[];
}
