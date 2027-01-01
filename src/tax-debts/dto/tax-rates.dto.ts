import { ApiProperty } from '@nestjs/swagger';
import { IsCalendarDate } from '../../common/validation/is-calendar-date.decorator.js';
import {
  IsPercentage,
  PERCENTAGE,
} from '../../common/validation/is-percentage.decorator.js';

export class CreateTaxRatesDto {
  @ApiProperty({
    description:
      'Primer día en que rigen estas tasas (`YYYY-MM-DD`), posterior a `date` de la deuda. Puede ser pasado o futuro. Si ya había tasas desde ese día, las reemplaza',
    format: 'date',
    example: '2026-08-01',
  })
  @IsCalendarDate()
  from!: string;

  @ApiProperty({
    description:
      'La tasa **anual** de los primeros `overdueAfterDays` días de atraso, como texto (`"7.90"` es 7.90 %)',
    example: '7.90',
    pattern: PERCENTAGE.source,
  })
  @IsPercentage()
  interestRate!: string;

  @ApiProperty({
    description:
      'La tasa **anual** después de `overdueAfterDays` días de atraso, como texto',
    example: '11.90',
    pattern: PERCENTAGE.source,
  })
  @IsPercentage()
  overdueInterestRate!: string;
}

export class TaxRatesDto {
  @ApiProperty({
    description: 'Primer día en que rigen (`YYYY-MM-DD`)',
    format: 'date',
    example: '2026-08-01',
  })
  from!: string;

  @ApiProperty({
    description:
      'La tasa anual de los primeros `overdueAfterDays` días de atraso',
    example: '7.90',
  })
  interestRate!: string;

  @ApiProperty({
    description: 'La tasa anual después de `overdueAfterDays` días de atraso',
    example: '11.90',
  })
  overdueInterestRate!: string;
}
