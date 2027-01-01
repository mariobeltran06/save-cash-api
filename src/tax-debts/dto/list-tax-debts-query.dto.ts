import { OmitType } from '@nestjs/swagger';
import { ListBankCreditsQueryDto } from '../../bank-credits/dto/list-bank-credits-query.dto.js';

export class ListTaxDebtsQueryDto extends OmitType(ListBankCreditsQueryDto, [
  'bankId',
]) {}
