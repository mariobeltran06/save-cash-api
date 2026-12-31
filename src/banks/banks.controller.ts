import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  ApiRateLimited,
  ApiSession,
} from '../common/openapi/api-error.decorator.js';
import { ApiPage } from '../common/pagination/api-page.decorator.js';
import { Page } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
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
      'Devuelve los bancos y las cajas de crédito por orden alfabético, para que el usuario elija uno. Con `?limit=100` llegan todos en una sola página.',
  })
  @ApiPage(BankResponseDto, 'Una página de bancos')
  async list(
    @Query() { type, ...page }: ListBanksQueryDto,
  ): Promise<Page<BankResponseDto>> {
    const query = this.banks.createQueryBuilder('bank');
    if (type) query.where('bank.type = :type', { type });
    const found = await paginate(query, page, 'name', 'ASC');
    return found.map((bank) => BankResponseDto.from(bank));
  }
}
