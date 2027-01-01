import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { SavingsMovementType } from '../savings-enums.js';

export class ListSavingsMovementsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo los depósitos (`deposit`), los retiros (`withdrawal`) o los intereses (`interest`). Sin él llegan todos',
    enum: SavingsMovementType,
    enumName: 'SavingsMovementType',
  })
  @IsOptional()
  @IsEnum(SavingsMovementType)
  type?: SavingsMovementType;
}
