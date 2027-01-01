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
import type { SavingsSums } from '../savings/accounts.service.js';
import type { SavingsAccount } from '../savings/savings-account.entity.js';
import {
  bankAccountNotFound,
  CLOSED_ACCOUNT_WITH_MONEY,
  INSUFFICIENT_FUNDS,
  MOVEMENT_BEFORE_ACCOUNT,
  OVERDRAFT_NOT_ALLOWED,
  PAYMENT_WITHDRAWAL,
  savingsMovementNotFound,
} from '../savings/savings-errors.js';
import { BankAccountsService } from './bank-accounts.service.js';
import {
  BankAccountMovementResponseDto,
  CreateBankAccountMovementDto,
  ListBankAccountMovementsQueryDto,
} from './dto/bank-account-movement.dto.js';
import {
  BankAccountResponseDto,
  BankAccountsSummaryDto,
} from './dto/bank-account-response.dto.js';
import {
  CreateBankAccountDto,
  ListBankAccountsQueryDto,
  UpdateBankAccountDto,
} from './dto/bank-account.dto.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const AccountId = (): ParameterDecorator =>
  Param('id', new ParseUUIDPipe({ exceptionFactory: bankAccountNotFound }));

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
  message: 'Bank account not found',
};

const ApiAccountNotFound = (): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe una cuenta con ese `id`, o es de otro usuario',
    [ACCOUNT_NOT_FOUND],
  );

const AMOUNT_DETAIL =
  'amount must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"';
const TYPE_DETAIL =
  'type must be one of the following values: checking, simplified';
const DATE_DETAIL = 'date must be a valid date (YYYY-MM-DD)';
const BROKEN_RULES = [
  {
    summary: 'El banco no está en el listado',
    message: 'Bank not found',
    code: 'BANK_NOT_FOUND',
  },
  OVERDRAFT_NOT_ALLOWED,
];
@ApiTags('bank-accounts')
@ApiSession()
@ApiRateLimited()
@Controller('bank-accounts')
export class BankAccountsController {
  constructor(
    private readonly accounts: BankAccountsService,
    private readonly attachments: AttachmentsService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Registrar una cuenta corriente o simplificada',
    description: `Guarda una cuenta propia a nombre de quien inició sesión.

- El banco se elige en \`GET /api/v1/banks\`. Puedes tener varias cuentas en el mismo.
- Si ya tenías dinero en ella, envíalo en \`initialBalance\`. Suma al balance del mes, porque está disponible. Si viene de ingresos que ya registraste aquí, envía también \`"countsInitialBalance": false\` para que no cuente dos veces.
- Si tu banco te permite sobregiro en una cuenta corriente, envía su límite en \`overdraftLimit\`. Sin él, la cuenta no puede quedar en menos de cero.
- No envíes el número completo: solo se guardan los últimos 4 dígitos, y son opcionales.
- Repetir la petición crea otra cuenta.`,
  })
  @ApiCreatedResponse({
    description: 'Cuenta registrada',
    type: BankAccountResponseDto,
  })
  @ApiInvalidBody([TYPE_DETAIL, DATE_DETAIL], ...BROKEN_RULES)
  async create(
    @CurrentUser() user: User,
    @Body() body: CreateBankAccountDto,
  ): Promise<BankAccountResponseDto> {
    return this.withSums(await this.accounts.create(user.id, body));
  }

  @Get()
  @ApiOperation({
    summary: 'Listar mis cuentas corrientes y simplificadas',
    description: `Devuelve las cuentas de quien inició sesión, por páginas, con lo que hay hoy en cada una. Van por \`date\`, de la más reciente a la más antigua.

- Los filtros se pueden combinar: \`?type=checking&status=active\`.
- Al pasar de página, repite los mismos filtros.`,
  })
  @ApiPage(BankAccountResponseDto, 'Una página de cuentas')
  async list(
    @CurrentUser() user: User,
    @Query() query: ListBankAccountsQueryDto,
  ): Promise<Page<BankAccountResponseDto>> {
    const page = await this.accounts.list(user.id, query);
    const sums = await this.accounts.sumsOf(page.items, today());
    return page.map((account) => respond(account, sums));
  }

  // Before `:id`, which would take "summary" as an id.
  @Get('summary')
  @ApiOperation({
    summary: 'Ver cuánto tengo disponible en cada banco',
    description:
      'Suma lo que hay hoy en las cuentas corrientes y simplificadas de quien inició sesión: el total y lo de cada banco. Los ahorros están aparte, en `GET /api/v1/savings-accounts/summary`. Los movimientos con fecha futura cuentan al llegar su día. Los bancos llegan por páginas, de mayor a menor; los totales suman todos, no solo los de la página.',
  })
  @ApiPageWithTotals(BankAccountsSummaryDto, 'Lo que hay, en total y por banco')
  summarize(
    @CurrentUser() user: User,
    @Query() query: PageQueryDto,
  ): Promise<PageWithTotals<BankAccountsSummaryDto>> {
    return this.accounts.summarize(user.id, today(), query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ver una cuenta corriente o simplificada',
    description:
      'Devuelve una cuenta de quien inició sesión, con lo que hay hoy.',
  })
  @ApiAccountId()
  @ApiOkResponse({ description: 'La cuenta', type: BankAccountResponseDto })
  @ApiAccountNotFound()
  async get(
    @CurrentUser() user: User,
    @AccountId() id: string,
  ): Promise<BankAccountResponseDto> {
    return this.withSums(await this.accounts.get(user.id, id));
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Corregir una cuenta corriente o simplificada',
    description: `Cambia solo los campos que envíes.

- Con \`"overdraftLimit": null\` se quita el sobregiro. El límite no puede ser menor que lo más que llegaste a usar, y una cuenta con sobregiro no puede pasar a simplificada sin quitarlo.
- Si ya no la usas, paga el sobregiro o saca lo que quede y envía \`"status": "closed"\`.
- Pasados 3 meses desde que la registraste ya no puedes enviar \`initialBalance\`, \`countsInitialBalance\` ni \`date\`. Lo demás se puede cambiar siempre.`,
  })
  @ApiAccountId()
  @ApiOkResponse({
    description: 'La cuenta ya corregida',
    type: BankAccountResponseDto,
  })
  @ApiInvalidBody(
    [TYPE_DETAIL, DATE_DETAIL],
    ...BROKEN_RULES,
    MOVEMENT_BEFORE_ACCOUNT,
    INSUFFICIENT_FUNDS,
  )
  @ApiRecordLock(
    'Se registró hace más de 3 meses y envías `initialBalance`, `countsInitialBalance` o `date`, o quedaría cerrada con dinero',
    CLOSED_ACCOUNT_WITH_MONEY,
  )
  @ApiAccountNotFound()
  async update(
    @CurrentUser() user: User,
    @AccountId() id: string,
    @Body() body: UpdateBankAccountDto,
  ): Promise<BankAccountResponseDto> {
    return this.withSums(await this.accounts.update(user.id, id, body));
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar una cuenta corriente o simplificada',
    description:
      'La borra para siempre, junto con sus movimientos. Su saldo inicial deja de contar en el balance de todos los meses. Los ingresos que llegaron a ella y lo que se pagó desde ella se conservan, como dinero en efectivo. Solo se puede durante los 3 meses siguientes a registrarla; después, ciérrala con `"status": "closed"`.',
  })
  @ApiAccountId()
  @ApiOkResponse({ description: 'Cuenta eliminada; `data` es `null`' })
  @ApiRecordLock('La cuenta se registró hace más de 3 meses')
  @ApiAccountNotFound()
  async delete(
    @CurrentUser() user: User,
    @AccountId() id: string,
  ): Promise<void> {
    await this.accounts.delete(user.id, id);
    await this.attachments.purge();
  }

  @Post(':id/movements')
  @ApiOperation({
    summary: 'Registrar un depósito o un retiro',
    description: `Registra dinero que entra o sale de la cuenta.

- \`deposit\`: metiste dinero que ya tenías, como efectivo. No cambia el balance, porque sigue disponible. Si es dinero nuevo, como el sueldo, no lo registres aquí: envía \`bankAccountId\` en el ingreso, en \`POST /api/v1/transactions\`, y el depósito se registra solo.
- \`withdrawal\`: sacaste dinero, por ejemplo en un cajero. Tampoco cambia el balance. Si es para pagar algo, envía \`bankAccountId\` en el gasto o en el pago de la deuda, y el retiro se registra solo. Igual al abrir o retirar un depósito a plazo, y al invertir o retirar una inversión.
- Para pasar dinero a otra de tus cuentas, registra un retiro en una y un depósito en la otra, con la misma fecha. Si la otra es de ahorro, ese depósito va en \`/savings-accounts\` y resta del balance.
- No se puede sacar más de lo que había ese día, más el límite de sobregiro si la cuenta tiene uno.
- Repetir la petición registra otro movimiento.`,
  })
  @ApiAccountId()
  @ApiCreatedResponse({
    description: 'Movimiento registrado',
    type: BankAccountMovementResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    MOVEMENT_BEFORE_ACCOUNT,
    INSUFFICIENT_FUNDS,
  )
  @ApiError(HttpStatus.CONFLICT, 'La cuenta está cerrada', [
    CLOSED_ACCOUNT_WITH_MONEY,
  ])
  @ApiAccountNotFound()
  async addMovement(
    @CurrentUser() user: User,
    @AccountId() id: string,
    @Body() body: CreateBankAccountMovementDto,
  ): Promise<BankAccountMovementResponseDto> {
    return BankAccountMovementResponseDto.from(
      await this.accounts.addMovement(user.id, id, body),
    );
  }

  @Get(':id/movements')
  @ApiOperation({
    summary: 'Listar los movimientos de una cuenta',
    description:
      'Devuelve los movimientos por páginas y por fecha, del más reciente al más antiguo; los del mismo día, del último registrado al primero. Con `type` llegan solo los depósitos o los retiros.',
  })
  @ApiAccountId()
  @ApiPage(BankAccountMovementResponseDto, 'Una página de movimientos')
  @ApiAccountNotFound()
  async listMovements(
    @CurrentUser() user: User,
    @AccountId() id: string,
    @Query() query: ListBankAccountMovementsQueryDto,
  ): Promise<Page<BankAccountMovementResponseDto>> {
    const page = await this.accounts.listMovements(user.id, id, query);
    const attachments = await this.attachments.ofOwners(
      'savingsMovementId',
      page.items.map((movement) => movement.id),
    );
    return page.map((movement) =>
      BankAccountMovementResponseDto.from(
        movement,
        attachments.get(movement.id),
      ),
    );
  }

  @Delete(':id/movements/:movementId')
  @ApiOperation({
    summary: 'Eliminar un movimiento',
    description:
      'Lo borra para siempre y recalcula el saldo. Para corregir uno, elimínalo y regístralo de nuevo. Lo que llegó con un ingreso se quita al eliminar ese ingreso, el retiro con el que se pagó algo, al eliminar ese gasto o pago, y el que abrió un depósito a plazo, con el depósito. Lo que llegó al retirar un depósito a plazo se quita al deshacer ese retiro. Lo que fue a una inversión o vino de ella se quita en la inversión. Solo se puede durante los 3 meses siguientes a registrarlo, y si la cuenta no queda con menos de cero, o de su sobregiro, ningún día.',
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
    'Ese dinero ya se sacó: la cuenta quedaría con menos de cero, o pasaría de su sobregiro',
    [INSUFFICIENT_FUNDS],
  )
  @ApiRecordLock(
    'El movimiento se registró hace más de 3 meses, es de un ingreso, un gasto, una deuda, un depósito a plazo o una inversión, o la cuenta está cerrada',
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
    await this.accounts.deleteMovement(user.id, id, movementId);
    await this.attachments.purge();
  }

  private async withSums(
    account: SavingsAccount,
  ): Promise<BankAccountResponseDto> {
    return respond(account, await this.accounts.sumsOf([account], today()));
  }
}

function respond(
  account: SavingsAccount,
  sums: Map<string, SavingsSums>,
): BankAccountResponseDto {
  const accountSums = sums.get(account.id);
  // Deleted by another request in between.
  if (!accountSums) throw bankAccountNotFound();
  return BankAccountResponseDto.from(account, accountSums);
}
