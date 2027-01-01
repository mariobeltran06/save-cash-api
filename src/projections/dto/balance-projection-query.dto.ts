import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';

export const DEFAULT_MONTHS = 12;
export const MAX_MONTHS = 60;

export class BalanceProjectionQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description: 'Cuántos meses completos calcular después del actual',
    type: 'integer',
    minimum: 1,
    maximum: MAX_MONTHS,
    default: DEFAULT_MONTHS,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_MONTHS)
  months: number = DEFAULT_MONTHS;
}
