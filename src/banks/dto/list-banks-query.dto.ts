import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { BankType } from '../bank.entity.js';

export class ListBanksQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo bancos (`bank`), bancos cooperativos (`cooperative`), sociedades de ahorro y crédito (`savings_and_loan`) o cajas de crédito (`credit_union`). Sin él llegan todos',
    enum: BankType,
    enumName: 'BankType',
  })
  @IsOptional()
  @IsEnum(BankType)
  type?: BankType;
}
