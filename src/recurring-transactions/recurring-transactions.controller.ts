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
  ErrorExample,
} from '../common/openapi/api-error.decorator.js';
import { ApiPage } from '../common/pagination/api-page.decorator.js';
import { Page } from '../common/pagination/page.js';
import {
  BANK_ACCOUNT_NOT_FOUND,
  INVALID_BANK_ACCOUNT_PAYMENT,
  INVALID_SAVINGS_PAYMENT,
  SAVINGS_ACCOUNT_NOT_FOUND,
  TWO_ACCOUNTS,
} from '../savings/savings-errors.js';
import { INVALID_REMITTANCE } from '../transactions/remittance.js';
import { COUNTRY_NOT_FOUND } from '../countries/country-code.js';
import { User } from '../users/user.entity.js';
import { CreateRecurringTransactionDto } from './dto/create-recurring-transaction.dto.js';
import { ListRecurringTransactionsQueryDto } from './dto/list-recurring-transactions-query.dto.js';
import { RecurringTransactionResponseDto } from './dto/recurring-transaction-response.dto.js';
import { UpdateRecurringTransactionDto } from './dto/update-recurring-transaction.dto.js';
import {
  recurringNotFound,
  RecurringTransactionsService,
} from './recurring-transactions.service.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const RecurringId = (): ParameterDecorator =>
  Param('id', new ParseUUIDPipe({ exceptionFactory: recurringNotFound }));

const ApiRecurringId = (): MethodDecorator =>
  ApiParam({
    name: 'id',
    description: 'El `id` del gasto o ingreso fijo',
    schema: { type: 'string', format: 'uuid' },
  });

const ApiRecurringNotFound = (): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe un gasto o ingreso fijo con ese `id`, o es de otro usuario',
    [
      {
        summary: 'Gasto o ingreso fijo no encontrado',
        message: 'Recurring transaction not found',
      },
    ],
  );

const ERRORS: ErrorExample[] = [
  INVALID_REMITTANCE,
  COUNTRY_NOT_FOUND,
  {
    summary: 'Categoría que no existe o es de otro tipo',
    message: 'Category not found for this type',
    code: 'INVALID_CATEGORY',
  },
  {
    summary: '`endDate` anterior a `startDate`',
    message: 'End date is before the start date',
    code: 'INVALID_END_DATE',
  },
  {
    summary: 'La tarjeta de crédito no existe o es de otro usuario',
    message: 'Credit card not found',
    code: 'CREDIT_CARD_NOT_FOUND',
  },
  {
    summary: 'Un ingreso fijo con tarjeta de crédito',
    message: 'A recurring income cannot have a credit card',
    code: 'INVALID_PAYMENT_METHOD',
  },
  SAVINGS_ACCOUNT_NOT_FOUND,
  BANK_ACCOUNT_NOT_FOUND,
  TWO_ACCOUNTS,
  INVALID_SAVINGS_PAYMENT,
  INVALID_BANK_ACCOUNT_PAYMENT,
];
const AMOUNT_DETAIL =
  'amount must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"';
const DATE_DETAIL = 'startDate must be a valid date (YYYY-MM-DD)';

@ApiTags('recurring-transactions')
@ApiSession()
@ApiRateLimited()
@Controller('recurring-transactions')
export class RecurringTransactionsController {
  constructor(private readonly recurring: RecurringTransactionsService) {}

  @Post()
  @ApiOperation({
    summary: 'Crear un gasto o ingreso fijo',
    description: `Guarda algo que se repite, como el salario o el alquiler, y desde entonces se registra solo en cada fecha.

- El día sale de \`startDate\`. Con \`monthly\` y el 31, en los meses más cortos se usa el último día.
- Con \`biweekly\` se repite dos veces al mes: el 15 y el último día si \`startDate\` cae en uno de ellos; si no, con 15 días de diferencia.
- Si \`startDate\` es hoy, el primero se registra ahora mismo. Si ya pasó, las fechas anteriores a hoy no se registran: agrégalas en \`POST /api/v1/transactions\` si te faltan.
- Para que se cobre en una tarjeta envía \`creditCardId\`; para que salga de una cuenta, \`savingsAccountId\` o \`bankAccountId\`. Un ingreso solo puede llegar a \`bankAccountId\`. Sin ninguno es en efectivo.
- Si es una remesa que siempre llega igual, sus datos (\`remittanceSender\`, \`remittanceCountry\` y \`remittanceChannel\`) pasan a cada ingreso que se registra. Son opcionales y no van en un gasto.
- No lo uses para las cuotas de tus créditos, préstamos o tarjetas: esas ya están en su módulo y contarían dos veces.
- Repetir la petición crea otro.`,
  })
  @ApiCreatedResponse({
    description: 'Gasto o ingreso fijo creado',
    type: RecurringTransactionResponseDto,
  })
  @ApiInvalidBody([AMOUNT_DETAIL, DATE_DETAIL], ...ERRORS)
  async create(
    @CurrentUser() user: User,
    @Body() body: CreateRecurringTransactionDto,
  ): Promise<RecurringTransactionResponseDto> {
    return RecurringTransactionResponseDto.from(
      await this.recurring.create(user.id, body),
    );
  }

  @Get()
  @ApiOperation({
    summary: 'Listar mis gastos e ingresos fijos',
    description:
      'Devuelve los de quien inició sesión, por páginas y en orden alfabético. Cada uno trae su próxima fecha en `nextDate`. Los filtros se pueden combinar; al pasar de página, repite los mismos.',
  })
  @ApiPage(
    RecurringTransactionResponseDto,
    'Una página de gastos e ingresos fijos',
  )
  async list(
    @CurrentUser() user: User,
    @Query() query: ListRecurringTransactionsQueryDto,
  ): Promise<Page<RecurringTransactionResponseDto>> {
    const page = await this.recurring.list(user.id, query);
    return page.map((plan) => RecurringTransactionResponseDto.from(plan));
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ver un gasto o ingreso fijo',
    description:
      'Devuelve uno de quien inició sesión. Los movimientos que ya registró están en `GET /api/v1/transactions?recurringTransactionId={id}`.',
  })
  @ApiRecurringId()
  @ApiOkResponse({
    description: 'El gasto o ingreso fijo',
    type: RecurringTransactionResponseDto,
  })
  @ApiRecurringNotFound()
  async get(
    @CurrentUser() user: User,
    @RecurringId() id: string,
  ): Promise<RecurringTransactionResponseDto> {
    return RecurringTransactionResponseDto.from(
      await this.recurring.get(user.id, id),
    );
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Cambiar, pausar o reanudar un gasto o ingreso fijo',
    description: `Cambia solo los campos que envíes, y solo de aquí en adelante: lo que ya se registró queda igual. Se puede siempre, aunque tenga más de 3 meses.

- Con \`"isPaused": true\` deja de registrarse. Al reanudarlo sigue en la siguiente fecha; las que pasaron en pausa no se registran.
- Si cambias la tarjeta o la cuenta, la nueva reemplaza a la que tenía. Para que sea en efectivo, envía como \`null\` la que tiene.
- \`type\` no se puede cambiar.
- Si un mes el monto fue distinto, corrige ese movimiento en \`PATCH /api/v1/transactions/{id}\`.`,
  })
  @ApiRecurringId()
  @ApiOkResponse({
    description: 'El gasto o ingreso fijo ya cambiado',
    type: RecurringTransactionResponseDto,
  })
  @ApiInvalidBody([AMOUNT_DETAIL, DATE_DETAIL], ...ERRORS)
  @ApiRecurringNotFound()
  async update(
    @CurrentUser() user: User,
    @RecurringId() id: string,
    @Body() body: UpdateRecurringTransactionDto,
  ): Promise<RecurringTransactionResponseDto> {
    return RecurringTransactionResponseDto.from(
      await this.recurring.update(user.id, id, body),
    );
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar un gasto o ingreso fijo',
    description:
      'Lo borra para siempre y deja de registrarse. Los movimientos que ya registró se quedan. Se puede siempre, aunque tenga más de 3 meses.',
  })
  @ApiRecurringId()
  @ApiOkResponse({
    description: 'Gasto o ingreso fijo eliminado; `data` es `null`',
  })
  @ApiRecurringNotFound()
  async delete(
    @CurrentUser() user: User,
    @RecurringId() id: string,
  ): Promise<void> {
    await this.recurring.delete(user.id, id);
  }
}
