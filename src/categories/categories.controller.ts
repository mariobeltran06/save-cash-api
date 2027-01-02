import { CurrentUser } from '@nestjs/authentication';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  ApiError,
  ApiInvalidBody,
  ApiRateLimited,
  ApiSession,
} from '../common/openapi/api-error.decorator.js';
import { ApiPage } from '../common/pagination/api-page.decorator.js';
import { Page } from '../common/pagination/page.js';
import { User } from '../users/user.entity.js';
import { CategoriesService, categoryNotFound } from './categories.service.js';
import { CategoryResponseDto } from './dto/category-response.dto.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { ListCategoriesQueryDto } from './dto/list-categories-query.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const CategoryId = (): ParameterDecorator =>
  Param('id', new ParseUUIDPipe({ exceptionFactory: categoryNotFound }));

const ApiCategoryId = (): MethodDecorator =>
  ApiParam({
    name: 'id',
    description: 'El `id` de la categoría',
    schema: { type: 'string', format: 'uuid' },
  });

const ApiCategoryNotFound = (): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe una categoría con ese `id`, o es de otro usuario',
    [{ summary: 'Categoría no encontrada', message: 'Category not found' }],
  );

const ApiTakenName = (): MethodDecorator =>
  ApiError(
    HttpStatus.CONFLICT,
    'Ya tienes una categoría de ese tipo con ese nombre',
    [{ summary: 'Nombre repetido', message: 'Category already exists' }],
  );

const NAME_DETAIL = 'name must be longer than or equal to 1 characters';

@ApiTags('categories')
@ApiSession()
@ApiRateLimited()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Post()
  @ApiOperation({
    summary: 'Crear una categoría',
    description:
      'Agrega una categoría propia, además de las que trae la cuenta. El mismo nombre puede existir una vez en gastos y otra en ingresos.',
  })
  @ApiCreatedResponse({
    description: 'Categoría creada',
    type: CategoryResponseDto,
  })
  @ApiInvalidBody([
    'type must be one of the following values: expense, income',
    NAME_DETAIL,
  ])
  @ApiTakenName()
  async create(
    @CurrentUser() user: User,
    @Body() body: CreateCategoryDto,
  ): Promise<CategoryResponseDto> {
    return CategoryResponseDto.from(
      await this.categories.create(user.id, body),
    );
  }

  @Get()
  @ApiOperation({
    summary: 'Listar mis categorías',
    description:
      'Devuelve las categorías de quien inició sesión, por páginas y en orden alfabético. Para llenar el selector de un gasto: `?type=expense&limit=100`.',
  })
  @ApiPage(CategoryResponseDto, 'Una página de categorías')
  async list(
    @CurrentUser() user: User,
    @Query() query: ListCategoriesQueryDto,
  ): Promise<Page<CategoryResponseDto>> {
    const page = await this.categories.list(user.id, query);
    return page.map((category) => CategoryResponseDto.from(category));
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ver una categoría',
    description: 'Devuelve una categoría de quien inició sesión.',
  })
  @ApiCategoryId()
  @ApiOkResponse({ description: 'La categoría', type: CategoryResponseDto })
  @ApiCategoryNotFound()
  async get(
    @CurrentUser() user: User,
    @CategoryId() id: string,
  ): Promise<CategoryResponseDto> {
    return CategoryResponseDto.from(await this.categories.get(user.id, id));
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Cambiar el nombre de una categoría',
    description:
      'Sus movimientos muestran el nombre nuevo. El tipo no se puede cambiar.',
  })
  @ApiCategoryId()
  @ApiOkResponse({
    description: 'La categoría con el nombre nuevo',
    type: CategoryResponseDto,
  })
  @ApiInvalidBody([NAME_DETAIL])
  @ApiCategoryNotFound()
  @ApiTakenName()
  async update(
    @CurrentUser() user: User,
    @CategoryId() id: string,
    @Body() body: UpdateCategoryDto,
  ): Promise<CategoryResponseDto> {
    return CategoryResponseDto.from(
      await this.categories.update(user.id, id, body),
    );
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar una categoría',
    description:
      'La borra para siempre, con su presupuesto, también el de los meses pasados. Sus movimientos no se borran: quedan sin categoría.',
  })
  @ApiCategoryId()
  @ApiOkResponse({ description: 'Categoría eliminada; `data` es `null`' })
  @ApiCategoryNotFound()
  async delete(
    @CurrentUser() user: User,
    @CategoryId() id: string,
  ): Promise<void> {
    await this.categories.delete(user.id, id);
  }
}
