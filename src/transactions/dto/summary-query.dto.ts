import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';

export class SummaryQueryDto extends PageQueryDto {
  @ApiProperty({
    description:
      'Mes del resumen (`YYYY-MM`). Envía el que ve el usuario en su dispositivo: la API no conoce su zona horaria',
    pattern: String.raw`^[1-9]\d{3}-(0[1-9]|1[0-2])$`,
    example: '2026-01',
  })
  @Matches(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/, {
    message: '$property must be a valid month (YYYY-MM)',
  })
  month!: string;
}
