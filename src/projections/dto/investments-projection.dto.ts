import { ApiProperty } from '@nestjs/swagger';

export class AnnualReturnsDto {
  @ApiProperty({
    description:
      'El caso bajo, en porcentaje al año: `annualReturn` menos `margin`. Es negativo si habría pérdida, y nunca menos de -100',
    example: '3.00',
  })
  low!: string;

  @ApiProperty({
    description: 'El caso normal: el `annualReturn` que enviaste',
    example: '8.00',
  })
  expected!: string;

  @ApiProperty({
    description: 'El caso alto: `annualReturn` más `margin`',
    example: '13.00',
  })
  high!: string;
}

export class InvestmentScenarioDto {
  @ApiProperty({
    description: 'Lo que tendrías invertido, con su ganancia, en dólares (USD)',
    example: '1080.00',
  })
  value!: string;

  @ApiProperty({
    description:
      'Lo que ganarías desde hoy, en dólares (USD). Es negativo si perderías',
    example: '80.00',
  })
  gain!: string;
}

export class ProjectedInvestmentsDto {
  @ApiProperty({ description: 'El mes (`YYYY-MM`)', example: '2026-03' })
  month!: string;

  @ApiProperty({
    description:
      'Lo que habrías agregado desde hoy hasta el final del mes, en dólares (USD). Es igual en los tres casos',
    example: '0.00',
  })
  contributed!: string;

  @ApiProperty({
    description: 'Cómo terminarías el mes en el caso bajo',
    type: InvestmentScenarioDto,
    example: { value: '1030.00', gain: '30.00' },
  })
  low!: InvestmentScenarioDto;

  @ApiProperty({
    description: 'Cómo terminarías el mes en el caso normal',
    type: InvestmentScenarioDto,
    example: { value: '1080.00', gain: '80.00' },
  })
  expected!: InvestmentScenarioDto;

  @ApiProperty({
    description: 'Cómo terminarías el mes en el caso alto',
    type: InvestmentScenarioDto,
    example: { value: '1130.00', gain: '130.00' },
  })
  high!: InvestmentScenarioDto;
}

/** One of the investments, from today to the last month. */
export class ProjectedInvestmentDto {
  @ApiProperty({
    description: 'El `id` de la inversión',
    format: 'uuid',
    example: '019c6a10-2b40-7d31-8a5e-4f7c9b1d3e52',
  })
  id!: string;

  @ApiProperty({ description: 'Su nombre', example: 'Fondo de inversión' })
  name!: string;

  @ApiProperty({
    description: 'De cuánto parte su cálculo, en dólares (USD)',
    example: '1000.00',
  })
  currentValue!: string;

  @ApiProperty({
    description: 'Cuánto le agregas al mes, en dólares (USD)',
    example: '0.00',
  })
  monthlyContribution!: string;

  @ApiProperty({
    description:
      'Su rendimiento al año en cada caso: el suyo de `returns`, o `annualReturn`',
    type: AnnualReturnsDto,
  })
  annualReturns!: AnnualReturnsDto;

  @ApiProperty({
    description: 'Cómo terminaría el último mes',
    type: ProjectedInvestmentsDto,
  })
  final!: ProjectedInvestmentsDto;
}

export class InvestmentsProjectionDto {
  @ApiProperty({
    description:
      'De cuánto parte el cálculo, en dólares (USD): lo que quedó en cada inversión después de su último retiro, más lo agregado desde entonces. Si nunca has retirado, es lo que has invertido, porque la ganancia todavía no se conoce',
    example: '1000.00',
  })
  currentValue!: string;

  @ApiProperty({
    description:
      'Cuánto agregas al mes, en dólares (USD): el promedio de los aportes de los últimos 3 meses, sin el monto con el que empezaste cada inversión',
    example: '0.00',
  })
  monthlyContribution!: string;

  @ApiProperty({
    description:
      'El rendimiento al año de cada caso, para las inversiones que no están en `returns`',
    type: AnnualReturnsDto,
  })
  annualReturns!: AnnualReturnsDto;

  @ApiProperty({
    description:
      'Cómo terminarías el último mes, aunque no esté en esta página',
    type: ProjectedInvestmentsDto,
  })
  final!: ProjectedInvestmentsDto;

  @ApiProperty({
    description:
      'El detalle de cada inversión abierta, de la más antigua a la más nueva. Juntas suman los totales. Llegan todas en cada página',
    type: [ProjectedInvestmentDto],
  })
  investments!: ProjectedInvestmentDto[];

  @ApiProperty({
    description: 'Una página de meses, desde el actual',
    type: [ProjectedInvestmentsDto],
  })
  months!: ProjectedInvestmentsDto[];
}
