import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { SavingsGoalStatus } from '../savings-enums.js';

export class ListSavingsGoalsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo las metas en curso (`active`) o solo las cumplidas (`completed`). Sin él llegan todas',
    enum: SavingsGoalStatus,
    enumName: 'SavingsGoalStatus',
  })
  @IsOptional()
  @IsEnum(SavingsGoalStatus)
  status?: SavingsGoalStatus;
}
