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
import { AttachmentsService } from '../attachments/attachments.service.js';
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
import { User } from '../users/user.entity.js';
import { CreateSavingsAccountDto } from './dto/create-savings-account.dto.js';
import { CreateSavingsMovementDto } from './dto/create-savings-movement.dto.js';
import { ListSavingsAccountsQueryDto } from './dto/list-savings-accounts-query.dto.js';
import { ListSavingsMovementsQueryDto } from './dto/list-savings-movements-query.dto.js';
import { SavingsAccountResponseDto } from './dto/savings-account-response.dto.js';
import { SavingsMovementResponseDto } from './dto/savings-movement-response.dto.js';
import { SavingsSummaryDto } from './dto/savings-summary.dto.js';
import { UpdateSavingsAccountDto } from './dto/update-savings-account.dto.js';
import type { SavingsAccount } from './savings-account.entity.js';
import {
  CLOSED_ACCOUNT_WITH_MONEY,
  INSUFFICIENT_SAVINGS,
  MOVEMENT_BEFORE_ACCOUNT,
  PAYMENT_WITHDRAWAL,
  savingsAccountNotFound,
  savingsMovementNotFound,
} from './savings-errors.js';
import type { SavingsSums } from './accounts.service.js';
import { SavingsService } from './savings.service.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const AccountId = (): ParameterDecorator =>
  Param('id', new ParseUUIDPipe({ exceptionFactory: savingsAccountNotFound }));

function MovementId(): ParameterDecorator {
  const pipe = new ParseUUIDPipe({ exceptionFactory: savingsMovementNotFound });
  return Param('movementId', pipe);
}

const ApiAccountId = (): MethodDecorator =>
  ApiParam({
    name: 'id',
    description: 'El `id` de la cuenta',
    schema: { type: 'string', format: 'uuid' },
  });

const ACCOUNT_NOT_FOUND = {
  summary: 'Cuenta no encontrada',
  message: 'Savings account not found',
};

const ApiAccountNotFound = (): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe una cuenta con ese `id`, o es de otro usuario',
    [ACCOUNT_NOT_FOUND],
  );

const AMOUNT_DETAIL =
  'amount must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"';
const DATE_DETAIL = 'date must be a valid date (YYYY-MM-DD)';
const BROKEN_RULES = [
  {
    summary: 'El banco no está en el listado',
    message: 'Bank not found',
    code: 'BANK_NOT_FOUND',
  },
  {
    summary: 'Hay tasa, pero no dice si es mensual o anual',
    message: 'Interest rate needs an interest period',
    code: 'INTEREST_PERIOD_REQUIRED',
  },
];
@ApiTags('savings-accounts')
@ApiSession()
@ApiRateLimited()
@Controller('savings-accounts')
export class SavingsController {
  constructor(
    private readonly savings: SavingsService,
    private readonly attachments: AttachmentsService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Registrar una cuenta de ahorro',
    description: `Guarda una cuenta propia a nombre de quien inició sesión.

- El banco se elige en \`GET /api/v1/banks\`. Puedes tener varias cuentas en el mismo.
- Si ya tenías dinero en ella, envíalo en \`initialBalance\`. No cambia el balance del mes.
- La tasa de interés es opcional: \`interestPeriod\` dice si es mensual o anual. Sirve para estimar lo que ganas.
- Tus metas de ahorro se crean después, en \`POST /api/v1/savings-accounts/{id}/goals\`.
- No envíes el número completo: solo se guardan los últimos 4 dígitos, y son opcionales.
- Repetir la petición crea otra cuenta.`,
  })
  @ApiCreatedResponse({
    description: 'Cuenta registrada',
    type: SavingsAccountResponseDto,
  })
  @ApiInvalidBody([DATE_DETAIL], ...BROKEN_RULES)
  async create(
    @CurrentUser() user: User,
    @Body() body: CreateSavingsAccountDto,
  ): Promise<SavingsAccountResponseDto> {
    return this.withSums(await this.savings.create(user.id, body));
  }

  @Get()
  @ApiOperation({
    summary: 'Listar mis cuentas de ahorro',
    description: `Devuelve las cuentas de quien inició sesión, por páginas, con lo que hay hoy en cada una. Van por \`date\`, de la más reciente a la más antigua.

- Los filtros se pueden combinar: \`?bankId=banco-agricola&status=active\`.
- Al pasar de página, repite los mismos filtros.`,
  })
  @ApiPage(SavingsAccountResponseDto, 'Una página de cuentas')
  async list(
    @CurrentUser() user: User,
    @Query() query: ListSavingsAccountsQueryDto,
  ): Promise<Page<SavingsAccountResponseDto>> {
    const page = await this.savings.list(user.id, query);
    const sums = await this.savings.sumsOf(page.items, today());
    return page.map((account) => respond(account, sums));
  }

  // Before `:id`, which would take "summary" as an id.
  @Get('summary')
  @ApiOperation({
    summary: 'Ver cuánto tengo ahorrado en cada banco',
    description:
      'Suma lo que hay hoy en las cuentas de quien inició sesión: el total y lo de cada banco. Los movimientos con fecha futura cuentan al llegar su día. Los bancos llegan por páginas, de mayor a menor; los totales suman todos, no solo los de la página.',
  })
  @ApiPageWithTotals(SavingsSummaryDto, 'Lo ahorrado, en total y por banco')
  summarize(
    @CurrentUser() user: User,
    @Query() query: PageQueryDto,
  ): Promise<PageWithTotals<SavingsSummaryDto>> {
    return this.savings.summarize(user.id, today(), query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ver una cuenta de ahorro',
    description:
      'Devuelve una cuenta de quien inició sesión, con lo que hay hoy, los intereses ganados y lo que ganaría en un mes.',
  })
  @ApiAccountId()
  @ApiOkResponse({ description: 'La cuenta', type: SavingsAccountResponseDto })
  @ApiAccountNotFound()
  async get(
    @CurrentUser() user: User,
    @AccountId() id: string,
  ): Promise<SavingsAccountResponseDto> {
    return this.withSums(await this.savings.get(user.id, id));
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Corregir una cuenta de ahorro',
    description: `Cambia solo los campos que envíes.

- Si ya no la usas, saca lo que quede y envía \`"status": "closed"\`.
- Con \`"interestRate": null\` se quita también \`interestPeriod\`.
- Pasados 3 meses desde que la registraste ya no puedes enviar \`initialBalance\` ni \`date\`. Lo demás se puede cambiar siempre.`,
  })
  @ApiAccountId()
  @ApiOkResponse({
    description: 'La cuenta ya corregida',
    type: SavingsAccountResponseDto,
  })
  @ApiInvalidBody(
    [DATE_DETAIL],
    ...BROKEN_RULES,
    MOVEMENT_BEFORE_ACCOUNT,
    INSUFFICIENT_SAVINGS,
  )
  @ApiRecordLock(
    'Se registró hace más de 3 meses y envías `initialBalance` o `date`, o quedaría cerrada con dinero',
    CLOSED_ACCOUNT_WITH_MONEY,
  )
  @ApiAccountNotFound()
  async update(
    @CurrentUser() user: User,
    @AccountId() id: string,
    @Body() body: UpdateSavingsAccountDto,
  ): Promise<SavingsAccountResponseDto> {
    return this.withSums(await this.savings.update(user.id, id, body));
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar una cuenta de ahorro',
    description:
      'La borra para siempre, junto con sus metas y sus movimientos, que dejan de contar en el balance de todos los meses. Lo que se pagó desde ella se conserva, como pagado con dinero disponible. Solo se puede durante los 3 meses siguientes a registrarla; después, ciérrala con `"status": "closed"`.',
  })
  @ApiAccountId()
  @ApiOkResponse({ description: 'Cuenta eliminada; `data` es `null`' })
  @ApiRecordLock('La cuenta se registró hace más de 3 meses')
  @ApiAccountNotFound()
  async delete(
    @CurrentUser() user: User,
    @AccountId() id: string,
  ): Promise<void> {
    await this.savings.delete(user.id, id);
    await this.attachments.purge();
  }

  @Post(':id/movements')
  @ApiOperation({
    summary: 'Registrar un depósito, un retiro o intereses',
    description: `Registra dinero que entra o sale de la cuenta.

- \`deposit\`: apartaste dinero. Resta del balance del mes en \`savingsDeposits\`, pero no es un gasto.
- \`withdrawal\`: sacaste dinero. Suma al balance en \`savingsWithdrawals\`, pero no es un ingreso. Si es para pagar algo, no lo registres aquí: envía \`savingsAccountId\` en el gasto o en el pago de la deuda, y el retiro se registra solo. Igual al abrir o retirar un depósito a plazo, y al invertir o retirar una inversión.
- \`interest\`: lo que el banco te pagó de intereses. Sube el saldo de la cuenta y no cambia el balance hasta que lo saques.
- Para pasar dinero entre dos de tus cuentas, registra un retiro en una y un depósito en la otra, con la misma fecha.
- No se puede sacar más de lo que había ese día.
- Repetir la petición registra otro movimiento.`,
  })
  @ApiAccountId()
  @ApiCreatedResponse({
    description: 'Movimiento registrado',
    type: SavingsMovementResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    MOVEMENT_BEFORE_ACCOUNT,
    INSUFFICIENT_SAVINGS,
  )
  @ApiError(HttpStatus.CONFLICT, 'La cuenta está cerrada', [
    CLOSED_ACCOUNT_WITH_MONEY,
  ])
  @ApiAccountNotFound()
  async addMovement(
    @CurrentUser() user: User,
    @AccountId() id: string,
    @Body() body: CreateSavingsMovementDto,
  ): Promise<SavingsMovementResponseDto> {
    return SavingsMovementResponseDto.from(
      await this.savings.addMovement(user.id, id, body),
    );
  }

  @Get(':id/movements')
  @ApiOperation({
    summary: 'Listar los movimientos de una cuenta',
    description:
      'Devuelve los movimientos por páginas y por fecha, del más reciente al más antiguo; los del mismo día, del último registrado al primero. Con `type` llegan solo los depósitos, los retiros o los intereses.',
  })
  @ApiAccountId()
  @ApiPage(SavingsMovementResponseDto, 'Una página de movimientos')
  @ApiAccountNotFound()
  async listMovements(
    @CurrentUser() user: User,
    @AccountId() id: string,
    @Query() query: ListSavingsMovementsQueryDto,
  ): Promise<Page<SavingsMovementResponseDto>> {
    const page = await this.savings.listMovements(user.id, id, query);
    const attachments = await this.attachments.ofOwners(
      'savingsMovementId',
      page.items.map((movement) => movement.id),
    );
    return page.map((movement) =>
      SavingsMovementResponseDto.from(movement, attachments.get(movement.id)),
    );
  }

  @Delete(':id/movements/:movementId')
  @ApiOperation({
    summary: 'Eliminar un movimiento',
    description:
      'Lo borra para siempre y recalcula el saldo. Para corregir uno, elimínalo y regístralo de nuevo. El retiro con el que se pagó algo se elimina al eliminar ese gasto o pago, y el que abrió un depósito a plazo, con el depósito. Lo que llegó al retirar un depósito a plazo se quita al deshacer ese retiro. Lo que fue a una inversión o vino de ella se quita en la inversión. Solo se puede durante los 3 meses siguientes a registrarlo, y si la cuenta no queda con menos de cero ningún día.',
  })
  @ApiAccountId()
  @ApiParam({
    name: 'movementId',
    description: 'El `id` del movimiento',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({ description: 'Movimiento eliminado; `data` es `null`' })
  @ApiError(
    HttpStatus.BAD_REQUEST,
    'Ese dinero ya se sacó: la cuenta quedaría con menos de cero',
    [INSUFFICIENT_SAVINGS],
  )
  @ApiRecordLock(
    'El movimiento se registró hace más de 3 meses, pagó un gasto o una deuda, es de un depósito a plazo o una inversión, o la cuenta está cerrada',
    CLOSED_ACCOUNT_WITH_MONEY,
    PAYMENT_WITHDRAWAL,
  )
  @ApiError(
    HttpStatus.NOT_FOUND,
    'No existe la cuenta o no tiene ese movimiento, o es de otro usuario',
    [
      ACCOUNT_NOT_FOUND,
      { summary: 'Movimiento no encontrado', message: 'Movement not found' },
    ],
  )
  async deleteMovement(
    @CurrentUser() user: User,
    @AccountId() id: string,
    @MovementId() movementId: string,
  ): Promise<void> {
    await this.savings.deleteMovement(user.id, id, movementId);
    await this.attachments.purge();
  }

  private async withSums(
    account: SavingsAccount,
  ): Promise<SavingsAccountResponseDto> {
    return respond(account, await this.savings.sumsOf([account], today()));
  }
}

function respond(
  account: SavingsAccount,
  sums: Map<string, SavingsSums>,
): SavingsAccountResponseDto {
  const accountSums = sums.get(account.id);
  // Deleted by another request in between.
  if (!accountSums) throw savingsAccountNotFound();
  return SavingsAccountResponseDto.from(account, accountSums);
}
