import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { IsPercentage } from '../../common/validation/is-percentage.decorator.js';
import { ProjectionQueryDto } from './projection-query.dto.js';

export const DEFAULT_MARGIN = '5';

export class InvestmentsProjectionQueryDto extends ProjectionQueryDto {
  @ApiProperty({
    description:
      'El rendimiento que esperas al año, en porcentaje, de 0 a 100 y con 2 decimales como máximo. Es el caso normal',
    example: '8',
  })
  @IsPercentage()
  annualReturn!: string;

  @ApiPropertyOptional({
    description:
      'Cuántos puntos de porcentaje resta el caso bajo y suma el caso alto. Con un rendimiento de 8 y un margen de 5, son 3 % y 13 %',
    type: String,
    default: DEFAULT_MARGIN,
    example: '5',
  })
  @IsPercentage()
  margin: string = DEFAULT_MARGIN;

  @ApiPropertyOptional({
    description:
      'El `id` de una inversión, para calcular solo esa con su propio rendimiento. Sin él se calculan todas juntas',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  investmentId?: string;
}
