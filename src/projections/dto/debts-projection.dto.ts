import { ApiProperty } from '@nestjs/swagger';

/** Where a debt is recorded. */
export enum DebtType {
  Loan = 'loan',
  BankCredit = 'bank_credit',
  ExtraFinancing = 'extra_financing',
  TaxDebt = 'tax_debt',
  CreditCard = 'credit_card',
  Pawn = 'pawn',
}

export class ProjectedDebtsMonthDto {
  @ApiProperty({ description: 'El mes (`YYYY-MM`)', example: '2026-03' })
  month!: string;

  @ApiProperty({
    description:
      'Todo lo que pagarías en el mes, en dólares (USD): `principal` más `interest` e `insurance`',
    example: '150.00',
  })
  paid!: string;

  @ApiProperty({
    description: 'La parte que baja lo que debes, en dólares (USD)',
    example: '130.00',
  })
  principal!: string;

  @ApiProperty({
    description: 'La parte que se va en intereses y mora, en dólares (USD)',
    example: '15.00',
  })
  interest!: string;

  @ApiProperty({
    description:
      'La parte que se va en los seguros de los créditos, en dólares (USD)',
    example: '5.00',
  })
  insurance!: string;

  @ApiProperty({
    description:
      'Lo que todavía deberías al terminar el mes, sin intereses, en dólares (USD)',
    example: '870.00',
  })
  remaining!: string;

  @ApiProperty({
    description: 'Cuántas deudas te quedarían al terminar el mes',
    type: 'integer',
    example: 2,
  })
  debtsLeft!: number;
}

/** One of the debts, from today until nothing is owed. */
export class ProjectedDebtDto {
  @ApiProperty({
    description: 'El `id` de la deuda, en el módulo de su `type`',
    format: 'uuid',
    example: '019c6a10-2b40-7d31-8a5e-4f7c9b1d3e52',
  })
  id!: string;

  @ApiProperty({
    description:
      'Qué es: `loan` (`/loans`), `bank_credit` (`/bank-credits`), `extra_financing` (`/extra-financings`), `tax_debt` (`/tax-debts`), `credit_card` (`/credit-cards`) o `pawn` (`/pawns`)',
    enum: DebtType,
    enumName: 'DebtType',
    example: DebtType.BankCredit,
  })
  type!: DebtType;

  @ApiProperty({
    description:
      'A quién o qué le debes: la persona, el banco, la tarjeta, `Hacienda` o el artículo empeñado',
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
    description: 'Lo que debes hoy, sin intereses, en dólares (USD)',
    example: '1000.00',
  })
  principal!: string;

  @ApiProperty({
    description:
      'Los intereses y la mora que te faltan por pagar hasta terminar, en dólares (USD), con los que ya debes hoy. `null` si no terminas',
    type: String,
    nullable: true,
    example: '66.19',
  })
  interest!: string | null;

  @ApiProperty({
    description:
      'Los seguros que te faltan por pagar hasta terminar, en dólares (USD). `null` si no terminas',
    type: String,
    nullable: true,
    example: '0.00',
  })
  insurance!: string | null;

  @ApiProperty({
    description:
      'Todo lo que te falta por pagar, en dólares (USD): `principal` más `interest` e `insurance`. `null` si no terminas',
    type: String,
    nullable: true,
    example: '1066.19',
  })
  total!: string | null;

  @ApiProperty({
    description:
      'Cuántos pagos te faltan, con los atrasados. `null` si no terminas',
    type: 'integer',
    nullable: true,
    example: 12,
  })
  paymentsLeft!: number | null;

  @ApiProperty({
    description:
      'El día del último pago (`YYYY-MM-DD`). `null` si con esa cuota no terminas en 50 años, casi siempre porque no alcanza ni para los intereses',
    type: String,
    format: 'date',
    nullable: true,
    example: '2027-02-15',
  })
  payoffDate!: string | null;
}

export class DebtsProjectionDto {
  @ApiProperty({
    description:
      'Lo que debes hoy entre todas tus deudas, sin intereses, en dólares (USD)',
    example: '1000.00',
  })
  principal!: string;

  @ApiProperty({
    description:
      'Los intereses y la mora que te faltan por pagar entre todas, en dólares (USD). `null` si alguna no termina',
    type: String,
    nullable: true,
    example: '66.19',
  })
  interest!: string | null;

  @ApiProperty({
    description:
      'Los seguros que te faltan por pagar entre todas, en dólares (USD). `null` si alguna no termina',
    type: String,
    nullable: true,
    example: '0.00',
  })
  insurance!: string | null;

  @ApiProperty({
    description:
      'Todo lo que te falta por pagar, en dólares (USD): `principal` más `interest` e `insurance`. `null` si alguna no termina',
    type: String,
    nullable: true,
    example: '1066.19',
  })
  total!: string | null;

  @ApiProperty({
    description:
      'El día en que terminas de pagar la última (`YYYY-MM-DD`). `null` si no debes nada o si alguna no termina',
    type: String,
    format: 'date',
    nullable: true,
    example: '2027-02-15',
  })
  payoffDate!: string | null;

  @ApiProperty({
    description:
      'El detalle de cada deuda, de la que terminas primero a la última; al final, las que no terminan. Llegan todas en cada página',
    type: [ProjectedDebtDto],
  })
  debts!: ProjectedDebtDto[];

  @ApiProperty({
    description: 'Una página de meses, desde el actual',
    type: [ProjectedDebtsMonthDto],
  })
  months!: ProjectedDebtsMonthDto[];
}
