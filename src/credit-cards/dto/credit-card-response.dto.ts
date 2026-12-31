import { ApiProperty, PickType } from '@nestjs/swagger';
import type { BankCredit } from '../../bank-credits/bank-credit.entity.js';
import { balanceOn, remainingTable } from '../../bank-credits/credit-ledger.js';
import { BankSummaryDto } from '../../banks/dto/bank-response.dto.js';
import { fromCents } from '../../common/money.js';
import { cycleOn } from '../card-cycle.js';
import {
  availableCredit,
  type CardSums,
  estimateCharges,
  statementOf,
} from '../card-statement.js';
import { CardStatus, InsuranceFrequency } from '../card-enums.js';
import { CreditCard } from '../credit-card.entity.js';

export class CardStatementDto {
  @ApiProperty({
    description:
      'La fecha del último corte ya terminado (`YYYY-MM-DD`): siempre es anterior a hoy',
    format: 'date',
    example: '2026-02-05',
  })
  closingDate!: string;

  @ApiProperty({
    description: 'La fecha límite para pagarlo (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-02-25',
  })
  dueDate!: string;

  @ApiProperty({
    description:
      'Lo que se debía al corte, en dólares (USD): el pago de contado. `"0.00"` si no se debía nada',
    example: '320.00',
  })
  amount!: string;

  @ApiProperty({
    description: 'Lo que se ha pagado después del corte, hasta hoy',
    example: '150.00',
  })
  paidAmount!: string;

  @ApiProperty({
    description: 'Lo que falta para pagarlo completo',
    example: '170.00',
  })
  remainingAmount!: string;

  @ApiProperty({
    description:
      'Lo que falta para cubrir el pago mínimo; `null` si la tarjeta no tiene `minimumPaymentRate`',
    type: String,
    nullable: true,
    example: '0.00',
  })
  remainingMinimum!: string | null;

  @ApiProperty({
    description:
      'Si ya pasó la fecha límite sin cubrir el pago mínimo, o el total si la tarjeta no tiene `minimumPaymentRate`',
    example: false,
  })
  isOverdue!: boolean;
}

export class EstimatedChargesDto {
  @ApiProperty({
    description:
      'Interés de lo que falta del estado de cuenta, por día desde el corte. `"0.00"` si no ha pasado la fecha límite',
    example: '0.00',
  })
  interest!: string;

  @ApiProperty({
    description:
      'Interés moratorio de lo que debiste pagar (el mínimo, o el total si no hay `minimumPaymentRate`), por día desde la fecha límite',
    example: '0.00',
  })
  lateInterest!: string;

  @ApiProperty({
    description: 'El cargo por sobregiro, si `balance` pasa de `creditLimit`',
    example: '0.00',
  })
  overdraft!: string;
}

export class CardRewardsDto {
  @ApiProperty({
    description: 'Cashback acumulado, en dólares (USD)',
    example: '12.50',
  })
  cashback!: string;

  @ApiProperty({ description: 'Puntos acumulados', example: '0.00' })
  points!: string;

  @ApiProperty({ description: 'Millas acumuladas', example: '0.00' })
  miles!: string;
}

export class CardExtraFinancingsDto {
  @ApiProperty({
    description: 'Cuántos hay sin cancelar',
    type: 'integer',
    example: 1,
  })
  count!: number;

  @ApiProperty({
    description: 'Lo que falta hoy para cancelarlos todos, en dólares (USD)',
    example: '850.00',
  })
  remainingAmount!: string;

  @ApiProperty({
    description:
      'Día de la cuota pendiente más antigua (`YYYY-MM-DD`). Si ya pasó, hay atraso. `null` si no se debe ninguna',
    type: String,
    format: 'date',
    nullable: true,
    example: '2026-02-25',
  })
  nextPaymentDate!: string | null;

  @ApiProperty({
    description:
      'Lo que toca pagar en cuotas ese día, sumando todos los extrafinanciamientos; si hay atraso, todo lo vencido hasta hoy. Es aparte de `statement`. `null` si no se debe ninguna',
    type: String,
    nullable: true,
    example: '45.10',
  })
  nextPaymentAmount!: string | null;

  static from(financings: BankCredit[], day: string): CardExtraFinancingsDto {
    const installments = financings.flatMap((financing) =>
      remainingTable(financing, financing, day),
    );
    const [first] = installments.map(({ date }) => date).sort();
    const until = first !== undefined && first > day ? first : day;
    return {
      count: financings.length,
      remainingAmount: fromCents(
        financings.reduce(
          (sum, financing) =>
            sum + balanceOn(financing, financing, day).remaining,
          0n,
        ),
      ),
      nextPaymentDate: first ?? null,
      nextPaymentAmount:
        first === undefined
          ? null
          : fromCents(
              installments
                .filter(({ date }) => date <= until)
                .reduce((sum, { payment }) => sum + payment, 0n),
            ),
    };
  }
}

export class CreditCardResponseDto {
  @ApiProperty({
    description:
      'Identificador único de la tarjeta. Se envía en `creditCardId` al registrar un gasto',
    format: 'uuid',
    example: '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47',
  })
  id!: string;

  @ApiProperty({ description: 'El banco que la emite', type: BankSummaryDto })
  bank!: BankSummaryDto;

  @ApiProperty({
    description: 'El nombre para reconocerla',
    example: 'Visa Oro',
  })
  name!: string;

  @ApiProperty({
    description: 'Los últimos 4 dígitos; `null` si no se enviaron',
    type: String,
    nullable: true,
    example: '4321',
  })
  lastFourDigits!: string | null;

  @ApiProperty({
    description:
      'El límite de crédito, en dólares (USD), como texto con 2 decimales',
    example: '1500.00',
  })
  creditLimit!: string;

  @ApiProperty({
    description:
      'Lo que se debe hoy: `initialBalance` más las compras y cargos, menos los reembolsos y pagos. Es negativo (`"-20.00"`) si hay saldo a favor',
    example: '215.50',
  })
  balance!: string;

  @ApiProperty({
    description:
      'Cuánto queda disponible hoy: `creditLimit` menos `balance`. `"0.00"` si se pasó del límite',
    example: '1284.50',
  })
  availableCredit!: string;

  @ApiProperty({
    description: 'El último estado de cuenta y lo que falta pagar de él',
    type: CardStatementDto,
  })
  statement!: CardStatementDto;

  @ApiProperty({
    description:
      'Los extrafinanciamientos de esta tarjeta que aún se deben. No están en `balance` ni en `statement`, y no usan `creditLimit`: se consultan y se pagan en `/extra-financings`',
    type: CardExtraFinancingsDto,
  })
  extraFinancings!: CardExtraFinancingsDto;

  @ApiProperty({
    description:
      'Lo que el banco podría cobrarte según tus tasas, en dólares (USD). Es un estimado y no está en `balance`: cuando te cobren, regístralo como un gasto con `creditCardId`',
    type: EstimatedChargesDto,
  })
  estimatedCharges!: EstimatedChargesDto;

  @ApiProperty({
    description:
      'Las recompensas que quedan: lo recibido menos lo gastado. Se registran en `/transactions` con `paymentMethod` `cashback`, `points` o `miles`, y no cambian `balance`',
    type: CardRewardsDto,
  })
  rewards!: CardRewardsDto;

  @ApiProperty({
    description:
      'Hasta qué día entran las compras en el estado de cuenta actual (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-03-05',
  })
  nextClosingDate!: string;

  @ApiProperty({
    description: 'La tasa de interés anual, en porcentaje',
    example: '36.00',
  })
  interestRate!: string;

  @ApiProperty({
    description: 'La tasa de interés moratorio anual; `null` si no se dio',
    type: String,
    nullable: true,
    example: '5.00',
  })
  lateInterestRate!: string | null;

  @ApiProperty({
    description:
      'El cargo por sobregiro, como porcentaje de lo que pasa del límite; `null` si no se dio',
    type: String,
    nullable: true,
    example: '5.00',
  })
  overdraftRate!: string | null;

  @ApiProperty({
    description: 'El cargo por sobregiro, como monto fijo; `null` si no se dio',
    type: String,
    nullable: true,
    example: null,
  })
  overdraftAmount!: string | null;

  @ApiProperty({
    description:
      'Cada cuánto se cobra el seguro: `monthly`, `yearly` o `none` si no tiene',
    enum: InsuranceFrequency,
    enumName: 'InsuranceFrequency',
    example: InsuranceFrequency.Monthly,
  })
  insuranceFrequency!: InsuranceFrequency;

  @ApiProperty({
    description:
      'Cuánto es cada cobro del seguro; `null` si no tiene. Al cobrarse se registra como un gasto con `creditCardId`',
    type: String,
    nullable: true,
    example: '3.50',
  })
  insuranceAmount!: string | null;

  @ApiProperty({
    description:
      'El porcentaje del estado de cuenta que es el pago mínimo; `null` si no se dio',
    type: String,
    nullable: true,
    example: '5.00',
  })
  minimumPaymentRate!: string | null;

  @ApiProperty({
    description: 'El día del mes de la fecha de corte',
    type: 'integer',
    example: 5,
  })
  closingDay!: number;

  @ApiProperty({
    description: 'El día del mes de la fecha límite de pago',
    type: 'integer',
    example: 25,
  })
  paymentDay!: number;

  @ApiProperty({
    description: 'Lo que ya se debía al llegar a `date`',
    example: '200.00',
  })
  initialBalance!: string;

  @ApiProperty({
    description: 'Desde qué día se lleva la cuenta (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-01-05',
  })
  date!: string;

  @ApiProperty({
    description: '`active` si se usa, `closed` si ya no',
    enum: CardStatus,
    enumName: 'CardStatus',
    example: CardStatus.Active,
  })
  status!: CardStatus;

  @ApiProperty({
    description: 'Cuándo se registró, en UTC (ISO 8601)',
    example: '2026-01-05T14:30:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Cuándo se modificó por última vez, en UTC (ISO 8601)',
    example: '2026-01-05T14:30:00.000Z',
  })
  updatedAt!: Date;

  /** `sums` are the ones of that `day`. */
  static from(
    card: CreditCard,
    sums: CardSums,
    financings: BankCredit[],
    day: string,
  ): CreditCardResponseDto {
    const cycle = cycleOn(card, day);
    const statement = statementOf(card, sums, cycle, day);
    return {
      id: card.id,
      bank: { id: card.bank.id, name: card.bank.name },
      name: card.name,
      lastFourDigits: card.lastFourDigits,
      creditLimit: card.creditLimit,
      balance: sums.balance,
      availableCredit: availableCredit(card.creditLimit, sums.balance),
      statement: {
        closingDate: cycle.lastClosingDate,
        dueDate: cycle.dueDate,
        ...statement,
      },
      extraFinancings: CardExtraFinancingsDto.from(financings, day),
      estimatedCharges: estimateCharges(
        card,
        statement,
        sums.balance,
        cycle,
        day,
      ),
      rewards: {
        cashback: sums.cashback,
        points: sums.points,
        miles: sums.miles,
      },
      nextClosingDate: cycle.nextClosingDate,
      interestRate: card.interestRate,
      lateInterestRate: card.lateInterestRate,
      overdraftRate: card.overdraftRate,
      overdraftAmount: card.overdraftAmount,
      insuranceFrequency: card.insuranceFrequency,
      insuranceAmount: card.insuranceAmount,
      minimumPaymentRate: card.minimumPaymentRate,
      closingDay: card.closingDay,
      paymentDay: card.paymentDay,
      initialBalance: card.initialBalance,
      date: card.date,
      status: card.status,
      createdAt: card.createdAt,
      updatedAt: card.updatedAt,
    };
  }
}

/** The card inside of something else. */
export class CreditCardSummaryDto extends PickType(CreditCardResponseDto, [
  'id',
  'name',
  'lastFourDigits',
]) {}
