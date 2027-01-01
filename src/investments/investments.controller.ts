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
import { ApiRecordLock } from '../common/record-lock.js';
import {
  ACCOUNT_CHOICE_ERRORS,
  INSUFFICIENT_FUNDS,
  INSUFFICIENT_SAVINGS,
  SAVINGS_PAYMENT_ERRORS,
} from '../savings/savings-errors.js';
import { User } from '../users/user.entity.js';
import {
  CreateContributionDto,
  CreateWithdrawalDto,
} from './dto/create-investment-movement.dto.js';
import { CreateInvestmentDto } from './dto/create-investment.dto.js';
import { InvestmentMovementResponseDto } from './dto/investment-movement-response.dto.js';
import { InvestmentResponseDto } from './dto/investment-response.dto.js';
import {
  ListInvestmentMovementsQueryDto,
  ListInvestmentsQueryDto,
} from './dto/list-investments-query.dto.js';
import { UpdateInvestmentDto } from './dto/update-investment.dto.js';
import {
  investmentMovementNotFound,
  investmentNotFound,
  InvestmentsService,
} from './investments.service.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const InvestmentId = (): ParameterDecorator =>
  Param('id', new ParseUUIDPipe({ exceptionFactory: investmentNotFound }));

function MovementId(): ParameterDecorator {
  return Param(
    'movementId',
    new ParseUUIDPipe({ exceptionFactory: investmentMovementNotFound }),
  );
}

const ApiInvestmentId = (): MethodDecorator =>
  ApiParam({
    name: 'id',
    description: 'El `id` de la inversión',
    schema: { type: 'string', format: 'uuid' },
  });

const INVESTMENT_NOT_FOUND = {
  summary: 'Inversión no encontrada',
  message: 'Investment not found',
};
const ApiInvestmentNotFound = (): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe una inversión con ese `id`, o es de otro usuario',
    [INVESTMENT_NOT_FOUND],
  );

const ApiMoneySpent = (): MethodDecorator =>
  ApiError(
    HttpStatus.BAD_REQUEST,
    'Lo retirado llegó a una cuenta y ya se sacó de ella',
    [INSUFFICIENT_SAVINGS, INSUFFICIENT_FUNDS],
  );

const AMOUNT_DETAIL =
  'amount must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"';
const TOTAL_VALUE_DETAIL =
  'totalValue must be a string with a number of up to 10 digits and 2 decimals, such as "25.50" or "0"';
const DATE_DETAIL = 'date must be a valid date (YYYY-MM-DD)';
const INVALID_DATE = {
  summary: 'La fecha es anterior a la inversión o posterior a hoy',
  message: 'Date is before the investment or after today',
  code: 'INVALID_INVESTMENT_DATE',
};
const INVALID_SOURCE = {
  summary:
    'Lleva `savingsAccountId` o `bankAccountId`, pero ya tenías la inversión',
  message: 'This investment was not opened from an account',
  code: 'INVALID_INVESTMENT_SOURCE',
};
const INVESTMENT_CLOSED = {
  summary: 'Habría un movimiento después de retirar todo',
  message: 'Everything was already withdrawn by that date',
  code: 'INVESTMENT_CLOSED',
};

@ApiTags('investments')
@ApiSession()
@ApiRateLimited()
@Controller('investments')
export class InvestmentsController {
  constructor(private readonly investments: InvestmentsService) {}

  @Post()
  @ApiOperation({
    summary: 'Registrar una inversión',
    description: `Guarda una inversión de quien inició sesión, con su nombre y lo que invertiste al empezar.

- Lo invertido resta del balance del mes en \`savingsDeposits\`, pero no es un gasto. Si ya la tenías antes de usar la app, envía \`"isPreexisting": true\` y no resta.
- Si el dinero salió de una de tus cuentas de ahorro, envía su \`id\` en \`savingsAccountId\`: el retiro se registra solo y el balance no cambia. Si salió de una corriente o simplificada, usa \`bankAccountId\`: el retiro también se registra solo, y la inversión resta del balance, porque ese dinero estaba disponible.
- Repetir la petición registra otra inversión. Para agregar dinero a una que ya existe, usa \`POST /api/v1/investments/{id}/contributions\`.`,
  })
  @ApiCreatedResponse({
    description: 'Inversión registrada',
    type: InvestmentResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    INVALID_DATE,
    INVALID_SOURCE,
    ...SAVINGS_PAYMENT_ERRORS,
  )
  create(
    @CurrentUser() user: User,
    @Body() body: CreateInvestmentDto,
  ): Promise<InvestmentResponseDto> {
    return this.investments.create(user.id, body);
  }

  @Get()
  @ApiOperation({
    summary: 'Listar mis inversiones',
    description:
      'Devuelve las inversiones de quien inició sesión, por páginas. Van por `date`, de la más reciente a la más antigua. Con `?status=active` ves solo las que siguen abiertas.',
  })
  @ApiPage(InvestmentResponseDto, 'Una página de inversiones')
  list(
    @CurrentUser() user: User,
    @Query() query: ListInvestmentsQueryDto,
  ): Promise<Page<InvestmentResponseDto>> {
    return this.investments.list(user.id, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ver una inversión',
    description:
      'Devuelve una inversión de quien inició sesión: lo que has puesto, lo que sigue invertido, lo que has retirado y lo que has ganado en esos retiros.',
  })
  @ApiInvestmentId()
  @ApiOkResponse({ description: 'La inversión', type: InvestmentResponseDto })
  @ApiInvestmentNotFound()
  get(
    @CurrentUser() user: User,
    @InvestmentId() id: string,
  ): Promise<InvestmentResponseDto> {
    return this.investments.get(user.id, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Corregir una inversión',
    description: `Cambia solo los campos que envíes.

- \`name\` y \`description\` se pueden cambiar siempre.
- \`amount\` y \`date\` corrigen lo que invertiste al empezar, y las ganancias se calculan de nuevo. Estos, \`isPreexisting\` y la cuenta solo se pueden cambiar durante los 3 meses siguientes a registrarla.
- Si el dinero salió de una cuenta, el retiro cambia con la inversión; con \`"savingsAccountId": null\` se quita (o \`"bankAccountId": null\`, si era corriente o simplificada).
- Para agregar dinero no cambies \`amount\`: usa \`POST /api/v1/investments/{id}/contributions\`.`,
  })
  @ApiInvestmentId()
  @ApiOkResponse({
    description: 'La inversión ya corregida',
    type: InvestmentResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    INVALID_DATE,
    INVALID_SOURCE,
    ...SAVINGS_PAYMENT_ERRORS,
  )
  @ApiRecordLock('La inversión se registró hace más de 3 meses')
  @ApiInvestmentNotFound()
  update(
    @CurrentUser() user: User,
    @InvestmentId() id: string,
    @Body() body: UpdateInvestmentDto,
  ): Promise<InvestmentResponseDto> {
    return this.investments.update(user.id, id, body);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar una inversión',
    description:
      'La borra para siempre con todos sus movimientos, que dejan de contar en el balance de todos los meses y en tus cuentas. Es para las que registraste por error: si retiraste el dinero, usa `POST /api/v1/investments/{id}/withdrawals`. Solo se puede durante los 3 meses siguientes a registrarla.',
  })
  @ApiInvestmentId()
  @ApiOkResponse({ description: 'Inversión eliminada; `data` es `null`' })
  @ApiMoneySpent()
  @ApiRecordLock('La inversión se registró hace más de 3 meses')
  @ApiInvestmentNotFound()
  async delete(
    @CurrentUser() user: User,
    @InvestmentId() id: string,
  ): Promise<void> {
    await this.investments.delete(user.id, id);
  }

  @Post(':id/contributions')
  @ApiOperation({
    summary: 'Agregar dinero a una inversión',
    description: `Registra más dinero en una inversión que ya tienes. Se puede siempre, aunque la hayas registrado hace más de 3 meses, mientras no la hayas retirado toda.

- Resta del balance de ese mes en \`savingsDeposits\`, pero no es un gasto.
- Puede salir de una de tus cuentas con \`savingsAccountId\` o \`bankAccountId\`, igual que al registrar la inversión.
- Si es anterior a un retiro, la ganancia de ese retiro se calcula de nuevo. En el mismo día, cuentan en el orden en que los registres.
- Repetir la petición agrega el dinero otra vez.`,
  })
  @ApiInvestmentId()
  @ApiCreatedResponse({
    description: 'Dinero agregado',
    type: InvestmentMovementResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    INVALID_DATE,
    ...SAVINGS_PAYMENT_ERRORS,
  )
  @ApiError(HttpStatus.CONFLICT, 'Ya retiraste toda la inversión', [
    INVESTMENT_CLOSED,
  ])
  @ApiInvestmentNotFound()
  contribute(
    @CurrentUser() user: User,
    @InvestmentId() id: string,
    @Body() body: CreateContributionDto,
  ): Promise<InvestmentMovementResponseDto> {
    return this.investments.contribute(user.id, id, body);
  }

  @Post(':id/withdrawals')
  @ApiOperation({
    summary: 'Retirar una parte o toda la inversión',
    description: `Registra un retiro y calcula cuánto ganaste o perdiste, en dólares y en porcentaje. Se puede siempre, aunque la hayas registrado hace más de 3 meses.

- En \`totalValue\` va todo lo que tenías justo antes de retirar. La ganancia (\`result.gain\`) es \`totalValue\` menos lo que seguía invertido.
- Sin \`amount\` retiras todo y la inversión queda cerrada (\`closed\`). Con \`amount\` retiras solo esa parte.
- En un retiro parcial, lo que sale y lo que queda llevan la misma proporción de tu dinero y de ganancia, así que ninguna ganancia se cuenta dos veces. Por ejemplo, invertiste $1500.00, tienes $1800.00 (ganaste 20 %) y retiras $600.00: $500.00 son tu dinero y $100.00, ganancia. Quedan $1200.00, de los que $1000.00 son tu dinero.
- Lo retirado suma al balance de ese mes en \`savingsWithdrawals\`, con su ganancia, pero no es un ingreso: no registres otro.
- Si llegó a una de tus cuentas de ahorro, envía su \`id\` en \`savingsAccountId\`: el depósito se registra solo y el balance no cambia. Si llegó a una corriente o simplificada, usa \`bankAccountId\`: suma al balance, porque queda disponible.
- Si lo perdiste todo, envía \`"totalValue": "0"\`: la inversión se cierra con una pérdida del 100 %.
- Para deshacer o corregir un retiro, elimínalo en \`DELETE /api/v1/investments/{id}/movements/{movementId}\`.`,
  })
  @ApiInvestmentId()
  @ApiCreatedResponse({
    description: 'Retiro registrado, con su ganancia o pérdida en `result`',
    type: InvestmentMovementResponseDto,
  })
  @ApiInvalidBody(
    [TOTAL_VALUE_DETAIL, DATE_DETAIL],
    {
      summary: 'Retira más de lo que había',
      message: 'The withdrawal is more than the total value',
      code: 'WITHDRAWAL_EXCEEDS_VALUE',
    },
    INVALID_DATE,
    ...ACCOUNT_CHOICE_ERRORS,
  )
  @ApiError(
    HttpStatus.CONFLICT,
    'Ya retiraste toda la inversión, o retiras todo antes de otro movimiento',
    [INVESTMENT_CLOSED],
  )
  @ApiInvestmentNotFound()
  withdraw(
    @CurrentUser() user: User,
    @InvestmentId() id: string,
    @Body() body: CreateWithdrawalDto,
  ): Promise<InvestmentMovementResponseDto> {
    return this.investments.withdraw(user.id, id, body);
  }

  @Get(':id/movements')
  @ApiOperation({
    summary: 'Listar los movimientos de una inversión',
    description:
      'Devuelve lo que pusiste y lo que retiraste, por páginas y por fecha, del más reciente al más antiguo; los del mismo día, del último registrado al primero. Cada retiro trae su ganancia en `result`. Con `type` llegan solo unos u otros.',
  })
  @ApiInvestmentId()
  @ApiPage(InvestmentMovementResponseDto, 'Una página de movimientos')
  @ApiInvestmentNotFound()
  listMovements(
    @CurrentUser() user: User,
    @InvestmentId() id: string,
    @Query() query: ListInvestmentMovementsQueryDto,
  ): Promise<Page<InvestmentMovementResponseDto>> {
    return this.investments.listMovements(user.id, id, query);
  }

  @Delete(':id/movements/:movementId')
  @ApiOperation({
    summary: 'Eliminar un movimiento de una inversión',
    description:
      'Lo borra para siempre y calcula de nuevo las ganancias. Para corregir uno, elimínalo y regístralo otra vez. Si el dinero salió de una cuenta, vuelve a ella; si llegó a una, sale de ella. Eliminar el retiro con el que se cerró la inversión la deja abierta otra vez. Lo que invertiste al empezar no se elimina aquí: se corrige en la inversión. Solo se puede durante los 3 meses siguientes a registrarlo.',
  })
  @ApiInvestmentId()
  @ApiParam({
    name: 'movementId',
    description: 'El `id` del movimiento',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({ description: 'Movimiento eliminado; `data` es `null`' })
  @ApiMoneySpent()
  @ApiRecordLock(
    'El movimiento se registró hace más de 3 meses, o es lo que invertiste al empezar',
    {
      summary: 'Es lo que invertiste al empezar',
      message: 'This contribution changes only with its investment',
      code: 'OPENING_CONTRIBUTION',
    },
  )
  @ApiError(
    HttpStatus.NOT_FOUND,
    'No existe la inversión o no tiene ese movimiento, o es de otro usuario',
    [
      INVESTMENT_NOT_FOUND,
      { summary: 'Movimiento no encontrado', message: 'Movement not found' },
    ],
  )
  async deleteMovement(
    @CurrentUser() user: User,
    @InvestmentId() id: string,
    @MovementId() movementId: string,
  ): Promise<void> {
    await this.investments.deleteMovement(user.id, id, movementId);
  }
}
