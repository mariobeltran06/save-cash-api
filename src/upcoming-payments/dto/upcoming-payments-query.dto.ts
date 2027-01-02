import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';

const DEFAULT_DAYS = 30;
const MAX_DAYS = 365;

export class UpcomingPaymentsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Hasta cuántos días después de hoy buscar. Lo atrasado llega siempre',
    type: 'integer',
    minimum: 1,
    maximum: MAX_DAYS,
    default: DEFAULT_DAYS,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_DAYS)
  days: number = DEFAULT_DAYS;
}
