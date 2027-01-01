import { ApiProperty } from '@nestjs/swagger';
import { fromCents, toCents } from '../../common/money.js';
import { debtOn } from '../pawn-ledger.js';
import { PawnPayment } from '../pawn-payment.entity.js';
import { PawnStatus } from '../pawn-status.js';
import { Pawn } from '../pawn.entity.js';

export class PawnResponseDto {
  @ApiProperty({
    description: 'Identificador único del empeño',
    format: 'uuid',
    example: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  })
  id!: string;

  @ApiProperty({
    description: 'El artículo empeñado',
    example: 'Laptop Dell',
  })
  item!: string;

  @ApiProperty({
    description: 'La casa de empeño; `null` si no se indicó',
    type: String,
    nullable: true,
    example: 'Casa de empeño del centro',
  })
  pawnShop!: string | null;

  @ApiProperty({
    description:
      'Lo que te prestaron por el artículo, en dólares (USD), como texto con 2 decimales',
    example: '200.00',
  })
  amount!: string;

  @ApiProperty({
    description: 'Porcentaje de interés mensual; `"0.00"` si no hay',
    example: '10.00',
  })
  interestRate!: string;

  @ApiProperty({
    description:
      'El interés cobrado hasta hoy, pagado o no. En uno recuperado, lo que pagaste por encima de `amount`; en uno no recuperado, lo cobrado hasta `closedOn`',
    example: '20.00',
  })
  interestAmount!: string;

  @ApiProperty({
    description: 'Todo lo que has pagado, en dólares (USD)',
    example: '20.00',
  })
  paidAmount!: string;

  @ApiProperty({
    description:
      'Lo que falta pagar hoy para recuperar el artículo, con su interés. `"0.00"` si ya no está empeñado',
    example: '200.00',
  })
  remainingAmount!: string;

  @ApiProperty({
    description: 'La parte de `remainingAmount` que no es interés',
    example: '200.00',
  })
  remainingPrincipal!: string;

  @ApiProperty({
    description:
      '`active` si sigue empeñado, `redeemed` si lo recuperaste, `forfeited` si no lo vas a recuperar o ya venció',
    enum: PawnStatus,
    enumName: 'PawnStatus',
    example: PawnStatus.Active,
  })
  status!: PawnStatus;

  @ApiProperty({
    description: 'Día en que lo empeñaste (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-10',
  })
  date!: string;

  @ApiProperty({
    description:
      'Último día para recuperarlo (`YYYY-MM-DD`). Al día siguiente, si sigue empeñado, pasa solo a `forfeited`',
    format: 'date',
    example: '2026-04-10',
  })
  dueDate!: string;

  @ApiProperty({
    description:
      'Día en que lo recuperaste o lo diste por perdido; `dueDate` si venció. `null` si sigue empeñado',
    type: String,
    format: 'date',
    nullable: true,
    example: null,
  })
  closedOn!: string | null;

  @ApiProperty({
    description:
      'Si cuenta en el balance del mes. Uno recuperado no cuenta, aunque sea `true`',
    example: true,
  })
  affectsBalance!: boolean;

  @ApiProperty({
    description: 'Texto libre; `null` si no tiene',
    type: String,
    nullable: true,
    example: 'Boleta 1542',
  })
  description!: string | null;

  @ApiProperty({
    description: 'Cuándo se registró, en UTC (ISO 8601)',
    example: '2026-01-10T14:30:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Cuándo se modificó por última vez, en UTC (ISO 8601)',
    example: '2026-01-10T14:30:00.000Z',
  })
  updatedAt!: Date;

  /** `payments` are all of them, by date. */
  static from(
    pawn: Pawn,
    payments: PawnPayment[],
    today: string,
  ): PawnResponseDto {
    const paid = payments.reduce(
      (sum, { amount }) => sum + toCents(amount),
      0n,
    );
    const { interest, remaining, principal } = amountsOf(
      pawn,
      payments,
      paid,
      today,
    );
    return {
      id: pawn.id,
      item: pawn.item,
      pawnShop: pawn.pawnShop,
      amount: pawn.amount,
      interestRate: pawn.interestRate,
      interestAmount: fromCents(interest),
      paidAmount: fromCents(paid),
      remainingAmount: fromCents(remaining),
      remainingPrincipal: fromCents(principal),
      status: pawn.status,
      date: pawn.date,
      dueDate: pawn.dueDate,
      closedOn: pawn.closedOn,
      affectsBalance: pawn.affectsBalance,
      description: pawn.description,
      createdAt: pawn.createdAt,
      updatedAt: pawn.updatedAt,
    };
  }
}

function amountsOf(
  pawn: Pawn,
  payments: PawnPayment[],
  paid: bigint,
  today: string,
): { interest: bigint; remaining: bigint; principal: bigint } {
  const nothing = { interest: 0n, remaining: 0n, principal: 0n };
  if (pawn.status === PawnStatus.Redeemed) {
    // What the pawnshop really charged, even if it isn't what we worked out.
    const over = paid - toCents(pawn.amount);
    return { ...nothing, interest: over > 0n ? over : 0n };
  }
  // The service checked the payments, so only the types allow a null here.
  const debt = debtOn(pawn, payments, pawn.closedOn ?? today) ?? nothing;
  return pawn.status === PawnStatus.Active
    ? debt
    : { ...nothing, interest: debt.interest };
}
