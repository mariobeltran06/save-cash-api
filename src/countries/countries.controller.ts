import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  ApiRateLimited,
  ApiSession,
} from '../common/openapi/api-error.decorator.js';
import { Country } from './country.entity.js';
import { CountryResponseDto } from './dto/country-response.dto.js';

@ApiTags('countries')
@ApiSession()
@ApiRateLimited()
@Controller('countries')
export class CountriesController {
  constructor(
    @InjectRepository(Country) private readonly countries: Repository<Country>,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Listar los países',
    description:
      'Devuelve los países y territorios del estándar ISO 3166-1 por orden alfabético, para que el usuario elija uno. Llegan todos, sin páginas.',
  })
  @ApiOkResponse({
    description: 'Los países',
    type: CountryResponseDto,
    isArray: true,
  })
  async list(): Promise<CountryResponseDto[]> {
    // All of them, as the banks: it only changes by migrations.
    const countries = await this.countries.find({ order: { name: 'ASC' } });
    return countries.map((country) => CountryResponseDto.from(country));
  }
}
