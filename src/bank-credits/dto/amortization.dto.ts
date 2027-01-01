import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { fromCents } from '../../common/money.js';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { PageWithTotals } from '../../common/pagination/page.js';
import { paginateList } from '../../common/pagination/paginate-list.js';
import { BankCredit } from '../bank-credit.entity.js';
import { Installment, planOf, remainingTable } from '../credit-ledger.js';

export enum AmortizationView {
  Remaining = 'remaining',
  Original = 'original',
}

export class AmortizationQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      '`remaining`: las cuotas que faltan, recalculadas con lo ya pagado, los pagos a capital y la mora. `original`: la tabla completa del contrato, sin contar los pagos',
    enum: AmortizationView,
    enumName: 'AmortizationView',
    default: AmortizationView.Remaining,
  })
  @IsEnum(AmortizationView)
  view: AmortizationView = AmortizationView.Remaining;
}

export class InstallmentDto {
  @ApiProperty({
    description: 'Número de la cuota en el contrato',
    type: 'integer',
    example: 1,
  })
  number!: number;

  @ApiProperty({
    description: 'Día en que vence (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-02-10',
  })
  date!: string;

  @ApiProperty({
    description:
      'Lo que se paga ese día, en dólares (USD): la suma de `principal`, `interest`, `insurance` y `lateInterest`',
    example: '169.05',
  })
  payment!: string;

  @ApiProperty({
    description: 'Cuánto de la cuota baja la deuda',
    example: '115.09',
  })
  principal!: string;

  @ApiProperty({
    description: 'Cuánto de la cuota es interés',
    example: '50.96',
  })
  interest!: string;

  @ApiProperty({
    description: 'Cuánto de la cuota es seguro',
    example: '3.00',
  })
  insurance!: string;

  @ApiProperty({
    description:
      'El interés moratorio hasta hoy. Va todo en la primera cuota pendiente',
    example: '0.00',
  })
  lateInterest!: string;

  @ApiProperty({
    description: 'El capital que queda después de pagarla',
    example: '4884.91',
  })
  balance!: string;
}

export class AmortizationResponseDto {
  @ApiProperty({
    description:
      'La suma de todas las cuotas de la tabla, no solo las de esta página, en dólares (USD)',
    example: '6085.47',
  })
  totalPayment!: string;

  @ApiProperty({
    description: 'La suma del interés de toda la tabla, sin la mora',
    example: '977.47',
  })
  totalInterest!: string;

  @ApiProperty({
    description:
      'Las cuotas de esta página, de la primera a la última. Vacía si ya no se debe nada',
    type: [InstallmentDto],
  })
  installments!: InstallmentDto[];

  static from(
    credit: BankCredit,
    { view, ...page }: AmortizationQueryDto,
    day: string,
  ): PageWithTotals<AmortizationResponseDto> {
    const table =
      view === AmortizationView.Original
        ? planOf(credit).table
        : remainingTable(credit, credit, day);
    const total = (column: 'payment' | 'interest') =>
      fromCents(table.reduce((sum, row) => sum + row[column], 0n));
    const { items, meta } = paginateList(
      table,
      page,
      `installments ${view}`,
      ({ number }) => ({ value: String(number), id: '' }),
      'ASC',
    );
    const data = {
      totalPayment: total('payment'),
      totalInterest: total('interest'),
      installments: items.map(toDto),
    };
    return new PageWithTotals(data, meta);
  }
}

const toDto = (row: Installment): InstallmentDto => ({
  number: row.number,
  date: row.date,
  payment: fromCents(row.payment),
  principal: fromCents(row.principal),
  interest: fromCents(row.interest),
  insurance: fromCents(row.insurance),
  lateInterest: fromCents(row.lateInterest),
  balance: fromCents(row.balance),
});
