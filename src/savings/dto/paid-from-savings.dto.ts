import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import type { SavingsMovement } from '../savings-movement.entity.js';

/** The account that pays, in the body of an expense or a payment. */
export const SavingsAccountId = (): PropertyDecorator =>
  applyDecorators(
    ApiPropertyOptional({
      description:
        'El `id` de tu cuenta de ahorro, si lo pagas desde ella. Se registra solo un retiro de ese monto en la cuenta, así que no registres otro. Sin él, o con `null`, sale de tu dinero disponible',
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

  static from(
    withdrawal: SavingsMovement | null | undefined,
  ): PayingAccountDto | null {
    if (!withdrawal) return null;
    const { id, name } = withdrawal.account;
    return { id, name };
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
