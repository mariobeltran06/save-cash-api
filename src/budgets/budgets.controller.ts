import { CurrentUser } from '@nestjs/authentication';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import {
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
import { ApiPageWithTotals } from '../common/pagination/api-page.decorator.js';
import { PageWithTotals } from '../common/pagination/page.js';
import { User } from '../users/user.entity.js';
import {
  budgetNotFound,
  BudgetsService,
  expenseCategoryNotFound,
} from './budgets.service.js';
import {
  BudgetResponseDto,
  BudgetsResponseDto,
} from './dto/budget-response.dto.js';
import { BudgetsQueryDto } from './dto/budgets-query.dto.js';
import { SetBudgetDto } from './dto/set-budget.dto.js';

const ApiCategoryId = (): MethodDecorator =>
  ApiParam({
    name: 'categoryId',
    description: 'El `id` de una categoría de gastos',
    schema: { type: 'string', format: 'uuid' },
  });

@ApiTags('budgets')
@ApiSession()
@ApiRateLimited()
@Controller('budgets')
export class BudgetsController {
  constructor(private readonly budgets: BudgetsService) {}

  @Get()
  @ApiOperation({
    summary: 'Ver mis presupuestos del mes y cuánto me queda',
    description: `Devuelve el límite de cada categoría, lo que llevas gastado en el mes y lo que te queda.

- Cuentan los mismos gastos que en \`expensesByCategory\`, de \`GET /api/v1/transactions/summary\`: los de todo el mes, también los que registraste con fecha futura. Una compra con tarjeta de crédito cuenta el día en que se hizo.
- No cuentan lo pagado con puntos o millas, ni los pagos de deudas, que no son gastos. Un reembolso es un ingreso y no baja lo gastado.
- Un gasto fijo cuenta desde el día en que se registra, no antes.
- Un mes pasado muestra el límite que tenía entonces. Uno futuro, el de hoy.
- Lo gastado en categorías sin límite, o sin categoría, va junto en \`unbudgeted\`.

Llegan por páginas, del presupuesto más gastado al menos gastado, y los totales suman todos. Al pasar de página, repite el mismo \`month\`.`,
  })
  @ApiPageWithTotals(
    BudgetsResponseDto,
    'Los totales del mes y una página de presupuestos',
    {
      summary: 'Mes no válido',
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: ['month must be a valid month (YYYY-MM)'],
    },
  )
  list(
    @CurrentUser() user: User,
    @Query() query: BudgetsQueryDto,
  ): Promise<PageWithTotals<BudgetsResponseDto>> {
    return this.budgets.list(user.id, query);
  }

  @Put(':categoryId')
  @ApiOperation({
    summary: 'Poner o cambiar el límite de una categoría',
    description: `Pone el límite mensual de una de tus categorías de gastos. Si ya tenía uno, lo reemplaza.

- Rige desde el mes actual y se repite cada mes hasta que lo cambies o lo quites. Los meses anteriores conservan el que tenían.
- Lo que sobra o falta un mes no pasa al siguiente.
- Es solo una guía: un gasto que pasa del límite se registra igual.`,
  })
  @ApiCategoryId()
  @ApiOkResponse({
    description: 'El presupuesto, con lo gastado en el mes actual',
    type: BudgetResponseDto,
  })
  @ApiInvalidBody([
    'amount must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"',
  ])
  @ApiError(
    HttpStatus.NOT_FOUND,
    'No existe una categoría con ese `id`, es de otro usuario o es de ingresos',
    [
      {
        summary: 'Categoría de gastos no encontrada',
        message: 'Expense category not found',
      },
    ],
  )
  set(
    @CurrentUser() user: User,
    // An id that isn't a UUID can't exist either, so it's the same 404.
    @Param(
      'categoryId',
      new ParseUUIDPipe({ exceptionFactory: expenseCategoryNotFound }),
    )
    categoryId: string,
    @Body() body: SetBudgetDto,
  ): Promise<BudgetResponseDto> {
    return this.budgets.set(user.id, categoryId, body);
  }

  @Delete(':categoryId')
  @ApiOperation({
    summary: 'Quitar el límite de una categoría',
    description:
      'Lo quita desde el mes actual. Los meses anteriores conservan el que tenían. No borra la categoría ni sus gastos.',
  })
  @ApiCategoryId()
  @ApiOkResponse({ description: 'Límite quitado; `data` es `null`' })
  @ApiError(
    HttpStatus.NOT_FOUND,
    'La categoría no tiene un límite este mes, no existe o es de otro usuario',
    [{ summary: 'Presupuesto no encontrado', message: 'Budget not found' }],
  )
  async delete(
    @CurrentUser() user: User,
    @Param(
      'categoryId',
      new ParseUUIDPipe({ exceptionFactory: budgetNotFound }),
    )
    categoryId: string,
  ): Promise<void> {
    await this.budgets.delete(user.id, categoryId);
  }
}
