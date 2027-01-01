import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import {
  InvestmentMovementType,
  InvestmentStatus,
} from '../investment-enums.js';

export class ListInvestmentsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo las que siguen abiertas (`active`) o las que ya retiraste por completo (`closed`). Sin él llegan todas',
    enum: InvestmentStatus,
    enumName: 'InvestmentStatus',
  })
  @IsOptional()
  @IsEnum(InvestmentStatus)
  status?: InvestmentStatus;
}

export class ListInvestmentMovementsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo lo que invertiste (`contribution`) o solo los retiros (`withdrawal`). Sin él llegan los dos',
    enum: InvestmentMovementType,
    enumName: 'InvestmentMovementType',
  })
  @IsOptional()
  @IsEnum(InvestmentMovementType)
  type?: InvestmentMovementType;
}
