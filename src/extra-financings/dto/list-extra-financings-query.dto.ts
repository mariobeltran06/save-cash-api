import { ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { ListBankCreditsQueryDto } from '../../bank-credits/dto/list-bank-credits-query.dto.js';

export class ListExtraFinancingsQueryDto extends OmitType(
  ListBankCreditsQueryDto,
  ['bankId'],
) {
  @ApiPropertyOptional({
    description: 'Solo los de esa tarjeta de crédito: su `id`',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  creditCardId?: string;
}
