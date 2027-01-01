import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsUUID,
  Matches,
} from 'class-validator';
import {
  IsPercentage,
  PERCENTAGE,
} from '../../common/validation/is-percentage.decorator.js';
import { ProjectionQueryDto } from './projection-query.dto.js';

export const DEFAULT_MARGIN = '5';

const UUID = '[\\da-f]{8}(?:-[\\da-f]{4}){3}-[\\da-f]{12}';
const OWN_RETURN = new RegExp(`^${UUID}:${PERCENTAGE.source.slice(1)}`, 'i');
const idOf = (item: unknown): string =>
  String(item).replace(/:.*/s, '').toLowerCase();

/** The return of each investment that has its own. */
export const returnsById = (returns: string[]): Map<string, string> =>
  new Map(
    returns.map((item) => [idOf(item), item.slice(item.indexOf(':') + 1)]),
  );

export class InvestmentsProjectionQueryDto extends ProjectionQueryDto {
  @ApiProperty({
    description:
      'El rendimiento que esperas al año, en porcentaje, de 0 a 100 y con 2 decimales como máximo. Es el caso normal de las inversiones que no están en `returns`',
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
      'El rendimiento propio de una inversión, como `id:porcentaje`. Repite el parámetro para cada una; las demás usan `annualReturn`',
    type: [String],
    maxItems: 100,
    example: ['019c6a10-2b40-7d31-8a5e-4f7c9b1d3e52:12'],
  })
  // Only one comes as a string.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? [value] : value,
  )
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique(idOf, {
    message: 'returns must have each investment only once',
  })
  @Matches(OWN_RETURN, {
    each: true,
    message:
      'each value in returns must be the id of an investment and a percentage from 0 to 100 with up to 2 decimals, such as "019c6a10-2b40-7d31-8a5e-4f7c9b1d3e52:12"',
  })
  returns: string[] = [];

  @ApiPropertyOptional({
    description:
      'El `id` de una inversión, para calcular solo esa con su propio rendimiento. Sin él se calculan todas',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  investmentId?: string;
}
