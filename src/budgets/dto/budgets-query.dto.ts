import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';

export class BudgetsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description: 'Qué mes ver (`YYYY-MM`). Sin él, el actual en El Salvador',
    pattern: String.raw`^[1-9]\d{3}-(0[1-9]|1[0-2])$`,
    example: '2026-01',
  })
  @IsOptional()
  @Matches(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/, {
    message: '$property must be a valid month (YYYY-MM)',
  })
  month?: string;
}
