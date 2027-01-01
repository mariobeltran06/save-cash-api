import { CurrentUser } from '@nestjs/authentication';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
import {
  ApiPage,
  ApiPageWithTotals,
} from '../common/pagination/api-page.decorator.js';
import { PageQueryDto } from '../common/pagination/page-query.dto.js';
import { Page, PageWithTotals } from '../common/pagination/page.js';
import { ApiRecordLock } from '../common/record-lock.js';
import { today } from '../common/today.js';
import {
  INSUFFICIENT_SAVINGS,
  MOVEMENT_BEFORE_ACCOUNT,
  ACCOUNT_CHOICE_ERRORS,
  SAVINGS_PAYMENT_ERRORS,
} from '../savings/savings-errors.js';
import { User } from '../users/user.entity.js';
import { CreateTermDepositDto } from './dto/create-term-deposit.dto.js';
import { ListTermDepositsQueryDto } from './dto/list-term-deposits-query.dto.js';
import { RenewTermDepositDto } from './dto/renew-term-deposit.dto.js';
import { TermDepositResponseDto } from './dto/term-deposit-response.dto.js';
import { TermDepositsSummaryDto } from './dto/term-deposits-summary.dto.js';
import { UpdateTermDepositDto } from './dto/update-term-deposit.dto.js';
import { WithdrawTermDepositDto } from './dto/withdraw-term-deposit.dto.js';
import type { TermDeposit } from './term-deposit.entity.js';
import {
  termDepositNotFound,
  TermDepositsService,
} from './term-deposits.service.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const DepositId = (): ParameterDecorator =>
  Param('id', new ParseUUIDPipe({ exceptionFactory: termDepositNotFound }));

const ApiDepositId = (): MethodDecorator =>
  ApiParam({
    name: 'id',
    description: 'El `id` del depósito a plazo',
    schema: { type: 'string', format: 'uuid' },
  });

const ApiDepositNotFound = (): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe un depósito a plazo con ese `id`, o es de otro usuario',
    [
      {
        summary: 'Depósito no encontrado',
        message: 'Term deposit not found',
      },
    ],
  );

const ApiMoneySpent = (): MethodDecorator =>
  ApiError(
    HttpStatus.BAD_REQUEST,
    'El dinero llegó a una cuenta de ahorro y ya se sacó de ella',
    [INSUFFICIENT_SAVINGS],
  );

const AMOUNT_DETAIL =
  'amount must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"';
const DATE_DETAIL = 'date must be a valid date (YYYY-MM-DD)';
const INVALID_TERM = {
  summary: 'El plazo pasa de 3650 días, 120 meses o 10 años',
  message: 'The term is too long',
  code: 'INVALID_TERM',
};
const BROKEN_RULES = [
  {
    summary: 'El banco no está en el listado',
    message: 'Bank not found',
    code: 'BANK_NOT_FOUND',
  },
  INVALID_TERM,
  {
    summary:
      'Lleva `savingsAccountId` o `bankAccountId`, pero ya lo tenías o viene de una renovación',
    message: 'This deposit was not opened from an account',
    code: 'INVALID_DEPOSIT_SOURCE',
  },
  ...SAVINGS_PAYMENT_ERRORS,
];
const WITHDRAWAL_ERRORS = [
  {
    summary: 'La fecha es anterior al depósito o posterior a hoy',
    message: 'Date is before the deposit or after today',
    code: 'INVALID_WITHDRAWAL_DATE',
  },
  {
    summary: 'Es antes de vencer, sin decir cuánto entregó el banco',
    message: 'Send the amount received before the due date',
    code: 'WITHDRAWN_AMOUNT_REQUIRED',
  },
];
const DEPOSIT_RENEWED = {
  summary: 'El depósito se renovó: elimina antes la renovación',
  message: 'The term deposit was renewed',
  code: 'DEPOSIT_RENEWED',
};
const DEPOSIT_WITHDRAWN = {
  summary: 'El depósito ya se retiró',
  message: 'The term deposit was withdrawn',
  code: 'DEPOSIT_WITHDRAWN',
};

const toResponse = (deposit: TermDeposit): TermDepositResponseDto =>
  TermDepositResponseDto.from(deposit, today());

@ApiTags('term-deposits')
@ApiSession()
@ApiRateLimited()
@Controller('term-deposits')
export class TermDepositsController {
  constructor(private readonly deposits: TermDepositsService) {}

  @Post()
  @ApiOperation({
    summary: 'Registrar un depósito a plazo',
    description: `Guarda un depósito a plazo de quien inició sesión.

- El banco se elige en \`GET /api/v1/banks\`. Puedes tener varios en el mismo.
- \`dueDate\` se calcula con \`date\` y el plazo. Si es en meses o años y el mes no tiene ese día, vence el último.
- Lo depositado resta del balance del mes en \`savingsDeposits\`, pero no es un gasto. Si ya lo tenías antes de usar la app, envía \`"isPreexisting": true\` y no resta.
- Si el dinero salió de una de tus cuentas de ahorro, envía su \`id\` en \`savingsAccountId\`: el retiro se registra solo y suma lo mismo que resta el depósito, así que el balance no cambia. Si salió de una corriente o simplificada, usa \`bankAccountId\`: el retiro también se registra solo, y el depósito resta del balance, porque ese dinero estaba disponible.
- Repetir la petición registra otro depósito.`,
  })
  @ApiCreatedResponse({
    description: 'Depósito registrado',
    type: TermDepositResponseDto,
  })
  @ApiInvalidBody([AMOUNT_DETAIL, DATE_DETAIL], ...BROKEN_RULES)
  async create(
    @CurrentUser() user: User,
    @Body() body: CreateTermDepositDto,
  ): Promise<TermDepositResponseDto> {
    return toResponse(await this.deposits.create(user.id, body));
  }

  @Get()
  @ApiOperation({
    summary: 'Listar mis depósitos a plazo',
    description: `Devuelve los depósitos de quien inició sesión, por páginas. Van por \`date\`, del más reciente al más antiguo.

- Los filtros se pueden combinar: \`?bankId=banco-agricola&status=active\`.
- Con \`?status=matured\` ves los que ya vencieron y falta retirar o renovar.
- Al pasar de página, repite los mismos filtros.`,
  })
  @ApiPage(TermDepositResponseDto, 'Una página de depósitos')
  async list(
    @CurrentUser() user: User,
    @Query() query: ListTermDepositsQueryDto,
  ): Promise<Page<TermDepositResponseDto>> {
    const page = await this.deposits.list(user.id, query);
    return page.map(toResponse);
  }

  // Before `:id`, which would take "summary" as an id.
  @Get('summary')
  @ApiOperation({
    summary: 'Ver cuánto tengo en depósitos a plazo en cada banco',
    description:
      'Suma los depósitos de quien inició sesión que siguen hoy en el banco, también los vencidos sin retirar: el total, lo que ganarían y lo de cada banco. Lo que tienes en cuentas de ahorro está aparte, en `GET /api/v1/savings-accounts/summary`. Los bancos llegan por páginas, de mayor a menor; los totales suman todos, no solo los de la página.',
  })
  @ApiPageWithTotals(
    TermDepositsSummaryDto,
    'Lo depositado, en total y por banco',
  )
  async summarize(
    @CurrentUser() user: User,
    @Query() query: PageQueryDto,
  ): Promise<PageWithTotals<TermDepositsSummaryDto>> {
    return TermDepositsSummaryDto.from(
      await this.deposits.findHeld(user.id, today()),
      query,
    );
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ver un depósito a plazo',
    description:
      'Devuelve un depósito de quien inició sesión, con su vencimiento, los días que faltan y lo que ganaría.',
  })
  @ApiDepositId()
  @ApiOkResponse({ description: 'El depósito', type: TermDepositResponseDto })
  @ApiDepositNotFound()
  async get(
    @CurrentUser() user: User,
    @DepositId() id: string,
  ): Promise<TermDepositResponseDto> {
    return toResponse(await this.deposits.get(user.id, id));
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Corregir un depósito a plazo',
    description:
      'Cambia solo los campos que envíes y recalcula el vencimiento y los intereses. Solo se puede durante los 3 meses siguientes a registrarlo, y si no lo has retirado. Si salió de una cuenta de ahorro, el retiro cambia con él; con `"savingsAccountId": null` se quita (o `"bankAccountId": null`, si era corriente o simplificada). Para renovarlo usa `POST /api/v1/term-deposits/{id}/renew`.',
  })
  @ApiDepositId()
  @ApiOkResponse({
    description: 'El depósito ya corregido',
    type: TermDepositResponseDto,
  })
  @ApiInvalidBody([AMOUNT_DETAIL, DATE_DETAIL], ...BROKEN_RULES)
  @ApiRecordLock(
    'El depósito se registró hace más de 3 meses, o ya se retiró',
    DEPOSIT_WITHDRAWN,
  )
  @ApiDepositNotFound()
  async update(
    @CurrentUser() user: User,
    @DepositId() id: string,
    @Body() body: UpdateTermDepositDto,
  ): Promise<TermDepositResponseDto> {
    return toResponse(await this.deposits.update(user.id, id, body));
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar un depósito a plazo',
    description:
      'Lo borra para siempre y deja de contar en el balance de todos los meses, también su retiro. Es para los que registraste por error: si el banco te devolvió el dinero, usa `POST /api/v1/term-deposits/{id}/withdraw`. Si salió de una cuenta de ahorro, el dinero vuelve a ella. Eliminar una renovación la deshace: el depósito anterior vuelve a estar en el banco. Solo se puede durante los 3 meses siguientes a registrarlo.',
  })
  @ApiDepositId()
  @ApiOkResponse({ description: 'Depósito eliminado; `data` es `null`' })
  @ApiMoneySpent()
  @ApiRecordLock(
    'El depósito se registró hace más de 3 meses, o se renovó',
    DEPOSIT_RENEWED,
  )
  @ApiDepositNotFound()
  async delete(
    @CurrentUser() user: User,
    @DepositId() id: string,
  ): Promise<void> {
    await this.deposits.delete(user.id, id);
  }

  @Post(':id/withdraw')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Retirar un depósito a plazo',
    description: `El banco te devolvió el dinero. Se puede siempre, aunque lo hayas registrado hace más de 3 meses.

- Lo recibido suma al balance de ese mes en \`savingsWithdrawals\`, con los intereses, pero no es un ingreso.
- Sin \`amount\` se usa \`maturityAmount\`. Envíalo si el banco te entregó otra cantidad, y siempre que lo retires antes de \`dueDate\`.
- Si el dinero llegó a una de tus cuentas de ahorro, envía su \`id\` en \`savingsAccountId\`: el depósito en la cuenta se registra solo y el balance no cambia. Puede ser una cuenta distinta de la que salió. Si llegó a una corriente o simplificada, usa \`bankAccountId\`: suma al balance, porque queda disponible.
- Si lo renovaste, usa \`POST /api/v1/term-deposits/{id}/renew\`.`,
  })
  @ApiDepositId()
  @ApiOkResponse({
    description: 'El depósito ya retirado',
    type: TermDepositResponseDto,
  })
  @ApiInvalidBody(
    [DATE_DETAIL],
    ...WITHDRAWAL_ERRORS,
    ...ACCOUNT_CHOICE_ERRORS,
    MOVEMENT_BEFORE_ACCOUNT,
  )
  @ApiError(HttpStatus.CONFLICT, 'El depósito ya se retiró', [
    DEPOSIT_WITHDRAWN,
  ])
  @ApiDepositNotFound()
  async withdraw(
    @CurrentUser() user: User,
    @DepositId() id: string,
    @Body() body: WithdrawTermDepositDto,
  ): Promise<TermDepositResponseDto> {
    return toResponse(await this.deposits.withdraw(user.id, id, body));
  }

  @Post(':id/renew')
  @ApiOperation({
    summary: 'Renovar un depósito a plazo',
    description: `Registra en un solo paso que el depósito terminó y que empezó otro en el mismo banco. Devuelve el nuevo.

- Lo que no envíes queda igual que en el anterior: tasa, pago de intereses, plazo y descripción. Con \`{}\` se renueva el día en que venció, con las mismas condiciones.
- Sin \`amount\` se queda todo lo recibido, con sus intereses, y el balance no cambia. Si retiraste o agregaste una parte, envía en \`amount\` lo que quedó: solo cuenta la diferencia.
- Se puede siempre, aunque lo hayas registrado hace más de 3 meses. Antes de \`dueDate\` hay que enviar \`date\` y \`receivedAmount\`.
- El anterior queda como \`withdrawn\`. Para deshacer la renovación, elimina el nuevo.`,
  })
  @ApiDepositId()
  @ApiCreatedResponse({
    description: 'El depósito nuevo',
    type: TermDepositResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    ...WITHDRAWAL_ERRORS,
    INVALID_TERM,
    {
      summary: 'Con sus intereses pasa de 10 dígitos',
      message: 'The renewed amount is too large',
      code: 'RENEWAL_TOO_LARGE',
    },
  )
  @ApiError(HttpStatus.CONFLICT, 'El depósito ya se retiró o se renovó', [
    DEPOSIT_WITHDRAWN,
  ])
  @ApiDepositNotFound()
  async renew(
    @CurrentUser() user: User,
    @DepositId() id: string,
    @Body() body: RenewTermDepositDto,
  ): Promise<TermDepositResponseDto> {
    return toResponse(await this.deposits.renew(user.id, id, body));
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Deshacer el retiro de un depósito a plazo',
    description:
      'Quita el retiro, que deja de contar en el balance, y el depósito vuelve a estar en el banco. Si el dinero llegó a una cuenta de ahorro, también sale de ella. Sirve para corregir un retiro: deshazlo y regístralo de nuevo. Solo se puede durante los 3 meses siguientes a registrar el retiro.',
  })
  @ApiDepositId()
  @ApiOkResponse({
    description: 'El depósito, otra vez en el banco',
    type: TermDepositResponseDto,
  })
  @ApiMoneySpent()
  @ApiRecordLock(
    'El retiro se registró hace más de 3 meses, el depósito no se ha retirado o se renovó',
    DEPOSIT_RENEWED,
    {
      summary: 'El depósito no se ha retirado',
      message: 'The term deposit was not withdrawn',
      code: 'DEPOSIT_NOT_WITHDRAWN',
    },
  )
  @ApiDepositNotFound()
  async reopen(
    @CurrentUser() user: User,
    @DepositId() id: string,
  ): Promise<TermDepositResponseDto> {
    return toResponse(await this.deposits.reopen(user.id, id));
  }
}
