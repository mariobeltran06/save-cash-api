import { ApiProperty } from '@nestjs/swagger';
import { DebtType } from '../../projections/dto/debts-projection.dto.js';

/** Where a payment comes from: a debt or a recurring expense. */
export const UpcomingPaymentType = {
  ...DebtType,
  RecurringExpense: 'recurring_expense',
} as const;
export type UpcomingPaymentType =
  (typeof UpcomingPaymentType)[keyof typeof UpcomingPaymentType];

export class UpcomingPaymentDto {
  @ApiProperty({
    description:
      'El `id` de la deuda o del gasto fijo, en el módulo de su `type`. Se repite si tiene varios pagos en la lista',
    format: 'uuid',
    example: '019c6a10-2b40-7d31-8a5e-4f7c9b1d3e52',
  })
  id!: string;

  @ApiProperty({
    description:
      'Qué es: `loan` (`/loans`), `bank_credit` (`/bank-credits`), `extra_financing` (`/extra-financings`), `tax_debt` (`/tax-debts`), `credit_card` (`/credit-cards`), `pawn` (`/pawns`) o `recurring_expense` (`/recurring-transactions`)',
    enum: UpcomingPaymentType,
    enumName: 'UpcomingPaymentType',
    example: UpcomingPaymentType.BankCredit,
  })
  type!: UpcomingPaymentType;

  @ApiProperty({
    description:
      'A quién o qué le pagas: la persona, el banco, la tarjeta, `Hacienda`, el artículo empeñado o el nombre del gasto fijo',
    example: 'Banco Agrícola',
  })
  name!: string;

  @ApiProperty({
    description:
      'La descripción que le pusiste a la deuda, o `null`. Las tarjetas y los gastos fijos no tienen',
    type: String,
    nullable: true,
    example: 'Crédito para el carro',
  })
  description!: string | null;

  @ApiProperty({
    description: 'El día en que vence (`YYYY-MM-DD`), aunque ya haya pasado',
    format: 'date',
    example: '2026-02-15',
  })
  date!: string;

  @ApiProperty({
    description: 'Cuántos días faltan. `0` si vence hoy, y negativo si ya pasó',
    type: 'integer',
    example: 12,
  })
  daysLeft!: number;

  @ApiProperty({
    description: 'Si ya pasó su fecha sin pagarse',
    example: false,
  })
  isOverdue!: boolean;

  @ApiProperty({
    description:
      'Cuánto toca pagar, en dólares (USD). En una tarjeta es el pago de contado',
    example: '45.10',
  })
  amount!: string;

  @ApiProperty({
    description:
      'Lo que falta del pago mínimo de una tarjeta, en dólares (USD): `"0.00"` si ya lo cubriste. `null` si no es una tarjeta, si no tiene `minimumPaymentRate` o si su estado de cuenta no ha cerrado',
    type: String,
    nullable: true,
    example: null,
  })
  minimumAmount!: string | null;

  @ApiProperty({
    description:
      '`true` si el estado de cuenta de la tarjeta no ha cerrado: es lo que va hasta hoy y cambia con cada compra',
    example: false,
  })
  isEstimated!: boolean;

  @ApiProperty({
    description:
      'La tarjeta a la que se cobra el gasto fijo, o `null` si no se paga con una',
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  creditCardId!: string | null;
}

export class UpcomingPaymentsDto {
  @ApiProperty({
    description: 'El último día que se buscó (`YYYY-MM-DD`), incluido',
    format: 'date',
    example: '2026-03-05',
  })
  until!: string;

  @ApiProperty({
    description:
      'La suma de todos los pagos, también los atrasados, en dólares (USD)',
    example: '45.10',
  })
  total!: string;

  @ApiProperty({
    description: 'La parte de `total` que está atrasada, en dólares (USD)',
    example: '0.00',
  })
  overdueTotal!: string;

  @ApiProperty({
    description: 'Cuántos pagos son, en todas las páginas',
    type: 'integer',
    example: 1,
  })
  count!: number;

  @ApiProperty({
    description:
      'Una página de pagos, del más atrasado al más lejano. Los del mismo día van por nombre',
    type: [UpcomingPaymentDto],
  })
  payments!: UpcomingPaymentDto[];
}
