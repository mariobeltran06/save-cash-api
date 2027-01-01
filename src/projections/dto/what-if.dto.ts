import { ApiProperty } from '@nestjs/swagger';
import { DebtType } from './debts-projection.dto.js';

/** An amount in both cases. */
export class AmountChangeDto {
  @ApiProperty({
    description: 'Si todo sigue como hoy, en dólares (USD)',
    example: '1100.00',
  })
  without!: string;

  @ApiProperty({
    description: 'Con los cambios que pruebas, en dólares (USD)',
    example: '900.00',
  })
  with!: string;

  @ApiProperty({
    description:
      '`with` menos `without`, en dólares (USD). Es negativo si baja con los cambios',
    example: '-200.00',
  })
  difference!: string;
}

/** The same, for a debt that may never end. */
export class DebtAmountChangeDto {
  @ApiProperty({
    description:
      'Si todo sigue como hoy, en dólares (USD). `null` si así no terminas de pagar',
    type: String,
    nullable: true,
    example: '318.40',
  })
  without!: string | null;

  @ApiProperty({
    description:
      'Con los cambios que pruebas, en dólares (USD). `null` si tampoco terminas de pagar',
    type: String,
    nullable: true,
    example: '120.15',
  })
  with!: string | null;

  @ApiProperty({
    description:
      '`with` menos `without`, en dólares (USD): negativo es lo que te ahorras. `null` si uno de los dos lo es',
    type: String,
    nullable: true,
    example: '-198.25',
  })
  difference!: string | null;
}

export class PayoffDateChangeDto {
  @ApiProperty({
    description:
      'El día del último pago si todo sigue como hoy (`YYYY-MM-DD`). `null` si no debes nada o si así no terminas en 50 años',
    type: String,
    format: 'date',
    nullable: true,
    example: '2029-02-10',
  })
  without!: string | null;

  @ApiProperty({
    description:
      'El día del último pago con los cambios (`YYYY-MM-DD`). `null` si no debes nada o si tampoco terminas en 50 años',
    type: String,
    format: 'date',
    nullable: true,
    example: '2027-09-10',
  })
  with!: string | null;
}

export class WhatIfAccountDto {
  @ApiProperty({
    description: 'El `id` de la cuenta',
    format: 'uuid',
    example: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  })
  id!: string;

  @ApiProperty({ description: 'Su nombre', example: 'Ahorro para emergencias' })
  name!: string;

  @ApiProperty({
    description: 'Lo que tendría al terminar el último mes',
    type: AmountChangeDto,
  })
  finalBalance!: AmountChangeDto;

  @ApiProperty({
    description: 'Los intereses que ganaría hasta el final del último mes',
    type: AmountChangeDto,
  })
  interest!: AmountChangeDto;
}

export class WhatIfDebtDto {
  @ApiProperty({
    description: 'El `id` de la deuda, en el módulo de su `type`',
    format: 'uuid',
    example: '019c6a10-2b40-7d31-8a5e-4f7c9b1d3e52',
  })
  id!: string;

  @ApiProperty({
    description: 'Qué es, igual que en `GET /projections/debts`',
    enum: DebtType,
    enumName: 'DebtType',
    example: DebtType.BankCredit,
  })
  type!: DebtType;

  @ApiProperty({
    description:
      'A quién o qué le debes: la persona, el banco, la tarjeta o `Hacienda`',
    example: 'Banco Agrícola',
  })
  name!: string;

  @ApiProperty({
    description:
      'La descripción que le pusiste, o `null`. Las tarjetas no tienen',
    type: String,
    nullable: true,
    example: 'Crédito para el carro',
  })
  description!: string | null;

  @ApiProperty({
    description: 'Los intereses y la mora que te faltan por pagar',
    type: DebtAmountChangeDto,
  })
  interest!: DebtAmountChangeDto;

  @ApiProperty({
    description:
      'Todo lo que te falta por pagar: lo que debes, los intereses y los seguros',
    type: DebtAmountChangeDto,
  })
  total!: DebtAmountChangeDto;

  @ApiProperty({
    description: 'Cuándo terminas de pagarla',
    type: PayoffDateChangeDto,
  })
  payoffDate!: PayoffDateChangeDto;
}

export class WhatIfMonthDto {
  @ApiProperty({ description: 'El mes (`YYYY-MM`)', example: '2026-03' })
  month!: string;

  @ApiProperty({
    description:
      'Lo que tendrías disponible al terminar el mes, fuera de los ahorros',
    type: AmountChangeDto,
  })
  balance!: AmountChangeDto;

  @ApiProperty({
    description:
      'Lo que tendrías en cuentas de ahorro y depósitos a plazo al terminar el mes',
    type: AmountChangeDto,
  })
  savings!: AmountChangeDto;

  @ApiProperty({
    description: 'Lo que todavía deberías al terminar el mes, sin intereses',
    type: AmountChangeDto,
  })
  debt!: AmountChangeDto;
}

export class WhatIfDto {
  @ApiProperty({
    description:
      'Lo que tendrías disponible al terminar el último mes, aunque no esté en esta página',
    type: AmountChangeDto,
  })
  finalBalance!: AmountChangeDto;

  @ApiProperty({
    description:
      'Lo que tendrías en cuentas de ahorro y depósitos a plazo al terminar el último mes',
    type: AmountChangeDto,
  })
  finalSavings!: AmountChangeDto;

  @ApiProperty({
    description:
      'Lo que todavía deberías al terminar el último mes, sin intereses',
    type: AmountChangeDto,
  })
  finalDebt!: AmountChangeDto;

  @ApiProperty({
    description:
      'Los intereses y la mora que te faltan por pagar entre todas tus deudas, hasta terminarlas',
    type: DebtAmountChangeDto,
  })
  debtInterest!: DebtAmountChangeDto;

  @ApiProperty({
    description: 'Cuándo terminas de pagar la última de tus deudas',
    type: PayoffDateChangeDto,
  })
  payoffDate!: PayoffDateChangeDto;

  @ApiProperty({
    description:
      'El detalle de cada cuenta de `extraSavings`. Llegan todas en cada página',
    type: [WhatIfAccountDto],
  })
  accounts!: WhatIfAccountDto[];

  @ApiProperty({
    description:
      'El detalle de cada deuda de `extraPayments` y `oneTimePayments`, hasta su último pago. Llegan todas en cada página',
    type: [WhatIfDebtDto],
  })
  debts!: WhatIfDebtDto[];

  @ApiProperty({
    description: 'Una página de meses, desde el actual',
    type: [WhatIfMonthDto],
  })
  months!: WhatIfMonthDto[];
}
