import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { isBankAccount } from '../savings-ledger.js';
import type { SavingsMovement } from '../savings-movement.entity.js';

/** The account that pays, in the body of an expense or a payment. */
export const SavingsAccountId = (): PropertyDecorator =>
  applyDecorators(
    ApiPropertyOptional({
      description:
        'El `id` de tu cuenta de ahorro, si lo pagas desde ella. Se registra solo un retiro de ese monto en la cuenta, así que no registres otro. Sin él, o con `null`, sale de tu dinero disponible. No va junto con `bankAccountId`',
      type: String,
      format: 'uuid',
      nullable: true,
      example: null,
    }),
    IsOptional(),
    IsUUID(),
  );

/** The same for a checking or a simplified one. */
export const BankAccountId = (
  description = 'El `id` de tu cuenta corriente o simplificada, si lo pagas desde ella. Se registra solo un retiro de ese monto en la cuenta, así que no registres otro. No va junto con `savingsAccountId`',
): PropertyDecorator =>
  applyDecorators(
    ApiPropertyOptional({
      description,
      type: String,
      format: 'uuid',
      nullable: true,
      example: null,
    }),
    IsOptional(),
    IsUUID(),
  );

/** The account that paid, inside of something else. */
export class PayingAccountDto {
  @ApiProperty({
    description: 'Identificador único de la cuenta',
    format: 'uuid',
    example: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  })
  id!: string;

  @ApiProperty({
    description: 'El nombre que le puso el usuario',
    example: 'Ahorro para emergencias',
  })
  name!: string;

  /** In the field of its kind. */
  static from(movement: Pick<SavingsMovement, 'account'> | null | undefined): {
    savingsAccount: PayingAccountDto | null;
    bankAccount: PayingAccountDto | null;
  } {
    if (!movement) return { savingsAccount: null, bankAccount: null };
    const { id, name } = movement.account;
    return isBankAccount(movement.account)
      ? { savingsAccount: null, bankAccount: { id, name } }
      : { savingsAccount: { id, name }, bankAccount: null };
  }
}

/** The same, in the response of an expense or a payment. */
export const PayingAccount = (): PropertyDecorator =>
  ApiProperty({
    description:
      'La cuenta de ahorro de la que salió el dinero; `null` si no salió de una',
    type: PayingAccountDto,
    nullable: true,
  });

export const PayingBankAccount = (
  description = 'La cuenta corriente o simplificada de la que salió el dinero; `null` si no salió de una',
): PropertyDecorator =>
  ApiProperty({ description, type: PayingAccountDto, nullable: true });
