import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { CardStatus } from '../card-enums.js';

export class ListCreditCardsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo las que usas (`active`) o solo las cerradas (`closed`). Sin él llegan todas',
    enum: CardStatus,
    enumName: 'CardStatus',
  })
  @IsOptional()
  @IsEnum(CardStatus)
  status?: CardStatus;

  @ApiPropertyOptional({
    description: 'Solo las de ese banco: su `id` en `GET /api/v1/banks`',
  })
  @IsOptional()
  @IsString()
  bankId?: string;
}
