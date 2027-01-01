import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsEnum, ValidateIf } from 'class-validator';
import { SavingsGoalStatus } from '../savings-enums.js';
import { CreateSavingsGoalDto } from './create-savings-goal.dto.js';

export class UpdateSavingsGoalDto extends PartialType(CreateSavingsGoalDto, {
  // Leaving a field out keeps it, but only the optional ones can be null.
  skipNullProperties: false,
}) {
  @ApiPropertyOptional({
    description:
      '`completed` cuando ya la cumpliste, aunque hayas gastado el dinero; `active` para seguir ahorrando',
    enum: SavingsGoalStatus,
    enumName: 'SavingsGoalStatus',
    example: SavingsGoalStatus.Completed,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(SavingsGoalStatus)
  status?: SavingsGoalStatus;
}
