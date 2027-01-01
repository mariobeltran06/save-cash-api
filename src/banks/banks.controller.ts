import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  ApiError,
  ApiRateLimited,
  ApiSession,
} from '../common/openapi/api-error.decorator.js';
import { Bank } from './bank.entity.js';
import { BankResponseDto } from './dto/bank-response.dto.js';
import { ListBanksQueryDto } from './dto/list-banks-query.dto.js';

@ApiTags('banks')
@ApiSession()
@ApiRateLimited()
@Controller('banks')
export class BanksController {
  constructor(
    @InjectRepository(Bank) private readonly banks: Repository<Bank>,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Listar los bancos de El Salvador',
    description:
      'Devuelve los bancos y las cajas de crédito por orden alfabético, para que el usuario elija uno. Llegan todos, sin páginas.',
  })
  @ApiOkResponse({
    description: 'Los bancos',
    type: BankResponseDto,
    isArray: true,
  })
  @ApiError(HttpStatus.BAD_REQUEST, 'El tipo no es válido', [
    {
      summary: 'Tipo no válido',
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: [
        'type must be one of the following values: bank, cooperative, savings_and_loan, credit_union',
      ],
    },
  ])
  async list(@Query() { type }: ListBanksQueryDto): Promise<BankResponseDto[]> {
    // All of them: it's a short list that only changes by migrations.
    const banks = await this.banks.find({
      where: type ? { type } : {},
      order: { name: 'ASC', id: 'ASC' },
    });
    return banks.map((bank) => BankResponseDto.from(bank));
  }
}
