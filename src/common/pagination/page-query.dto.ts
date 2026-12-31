import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export const DEFAULT_PAGE_LIMIT = 20;
export const MAX_PAGE_LIMIT = 100;

/** The query of every list. Extend it to add filters. */
export class PageQueryDto {
  @ApiPropertyOptional({
    description: 'Cuántos elementos traer como máximo',
    type: 'integer',
    minimum: 1,
    maximum: MAX_PAGE_LIMIT,
    default: DEFAULT_PAGE_LIMIT,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_LIMIT)
  limit: number = DEFAULT_PAGE_LIMIT;

  @ApiPropertyOptional({
    description:
      'El `meta.nextCursor` de la página anterior, sin modificar. No se envía para pedir la primera página',
  })
  @IsOptional()
  @IsString()
  cursor?: string;
}
