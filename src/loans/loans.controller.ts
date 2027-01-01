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
import { minutes, Throttle } from '@nestjs/throttler';
import { AttachmentsService } from '../attachments/attachments.service.js';
import {
  ApiError,
  ApiInvalidBody,
  ApiRateLimited,
  ApiSession,
} from '../common/openapi/api-error.decorator.js';
import { ApiPage } from '../common/pagination/api-page.decorator.js';
import { ApiRecordLock } from '../common/record-lock.js';
import { Page } from '../common/pagination/page.js';
import { today } from '../common/today.js';
import {
  INVALID_BANK_ACCOUNT_PAYMENT,
  INVALID_SAVINGS_PAYMENT,
  SAVINGS_PAYMENT_ERRORS,
} from '../savings/savings-errors.js';
import { User } from '../users/user.entity.js';
import { CreateLoanMovementDto } from './dto/create-loan-movement.dto.js';
import { CreateLoanDto } from './dto/create-loan.dto.js';
import { ListLoanMovementsQueryDto } from './dto/list-loan-movements-query.dto.js';
import { ListLoansQueryDto } from './dto/list-loans-query.dto.js';
import { LoanMovementResponseDto } from './dto/loan-movement-response.dto.js';
import { LoanPayoffDto } from './dto/loan-payoff.dto.js';
import { LoanResponseDto } from './dto/loan-response.dto.js';
import { UpdateLoanDto } from './dto/update-loan.dto.js';
import {
  loanNotFound,
  LoansService,
  movementNotFound,
} from './loans.service.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const LoanId = (): ParameterDecorator =>
  Param('id', new ParseUUIDPipe({ exceptionFactory: loanNotFound }));

function MovementId(): ParameterDecorator {
  const pipe = new ParseUUIDPipe({ exceptionFactory: movementNotFound });
  return Param('movementId', pipe);
}

const ApiLoanId = (): MethodDecorator =>
  ApiParam({
    name: 'id',
    description: 'El `id` del préstamo',
    schema: { type: 'string', format: 'uuid' },
  });

const LOAN_NOT_FOUND = {
  summary: 'Préstamo no encontrado',
  message: 'Loan not found',
};

const ApiLoanNotFound = (): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe un préstamo con ese `id`, o es de otro usuario',
    [LOAN_NOT_FOUND],
  );

const AMOUNT_DETAIL =
  'amount must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"';
const DATE_DETAIL = 'date must be a valid date (YYYY-MM-DD)';
const INVALID_PAYMENT_DATE = {
  summary: 'Primera cuota anterior al préstamo',
  message: 'First payment date is before the loan date',
  code: 'INVALID_PAYMENT_DATE',
};
const INTEREST_PERIOD_REQUIRED = {
  summary: 'Interés sin período',
  message: 'Interest rate needs an interest period',
  code: 'INTEREST_PERIOD_REQUIRED',
};
const INVALID_MOVEMENT_DATE = {
  message: 'A movement is before the loan date',
  code: 'INVALID_MOVEMENT_DATE',
};
const INVALID_COUNTERPARTY = {
  summary: 'Faltan `person` y `email`, van los dos o el correo es el tuyo',
  message: 'Send the person or the email of someone else',
  code: 'INVALID_COUNTERPARTY',
};
const USER_NOT_FOUND = {
  summary: 'Nadie tiene una cuenta con ese correo',
  message: 'No other user has that email',
  code: 'USER_NOT_FOUND',
};
/** These routes tell whether an email has an account. */
const EMAIL_LIMIT = { default: { limit: 10, ttl: minutes(1) } };

const LOAN_BELOW_PAID = {
  message: 'Loan total is less than what was already paid',
  code: 'LOAN_BELOW_PAID',
};

@ApiTags('loans')
@ApiSession()
@ApiRateLimited()
@Controller('loans')
export class LoansController {
  constructor(
    private readonly loans: LoansService,
    private readonly attachments: AttachmentsService,
  ) {}

  @Post()
  @Throttle(EMAIL_LIMIT)
  @ApiOperation({
    summary: 'Registrar un préstamo',
    description: `Guarda un préstamo a nombre de quien inició sesión.

- \`direction\` dice quién debe: \`borrowed\` si te prestaron a ti, \`lent\` si tú prestaste.
- La otra persona va en \`person\` (nombre, apellido y parentesco) o, si tiene cuenta, en \`email\`. Con \`email\` no se le avisa ni ve el préstamo.
- Indica también cuánto se prestó, el monto de la cuota, cada cuánto se paga y el día de la primera.
- El interés es opcional. Si lo hay, \`interestPeriod\` dice si el porcentaje es mensual o anual.
- Cada mes, el día del préstamo, el interés se suma a la deuda y se calcula sobre lo que aún se debe. Con $500.00, al 10 % mensual se suman $50.00 el primer mes; al 12 % anual, $5.00.
- Los pagos, y el dinero que se preste después, van en \`POST /api/v1/loans/{id}/movements\`.
- No crea un ingreso ni un gasto, pero sí cambia el balance: lo que te prestan suma y lo que prestas resta. Con \`affectsBalance: false\` no cuenta, y tampoco cuando queda cancelado.
- Máximo 10 peticiones por minuto.
- Repetir la petición crea otro préstamo.`,
  })
  @ApiCreatedResponse({
    description: 'Préstamo registrado',
    type: LoanResponseDto,
  })
  @ApiInvalidBody(
    [
      'direction must be one of the following values: borrowed, lent',
      AMOUNT_DETAIL,
      'frequency must be one of the following values: daily, weekly, biweekly, monthly',
      DATE_DETAIL,
    ],
    INVALID_PAYMENT_DATE,
    INTEREST_PERIOD_REQUIRED,
    INVALID_COUNTERPARTY,
    USER_NOT_FOUND,
  )
  async create(
    @CurrentUser() user: User,
    @Body() body: CreateLoanDto,
  ): Promise<LoanResponseDto> {
    return LoanResponseDto.from(
      await this.loans.create(user.id, body),
      today(),
    );
  }

  @Get()
  @ApiOperation({
    summary: 'Listar mis préstamos',
    description: `Devuelve los préstamos de quien inició sesión, por páginas. Van por fecha, del más reciente al más antiguo; los del mismo día, del último registrado al primero.

- Los filtros se pueden combinar. Por ejemplo, lo que aún te deben: \`?direction=lent&status=pending\`.
- Al pasar de página, repite los mismos filtros.`,
  })
  @ApiPage(LoanResponseDto, 'Una página de préstamos')
  async list(
    @CurrentUser() user: User,
    @Query() query: ListLoansQueryDto,
  ): Promise<Page<LoanResponseDto>> {
    const page = await this.loans.list(user.id, query);
    const day = today();
    return page.map((loan) => LoanResponseDto.from(loan, day));
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ver un préstamo',
    description:
      'Devuelve un préstamo de quien inició sesión, con el total, lo pagado, lo que falta y la próxima fecha de pago. Sus movimientos están en `GET /api/v1/loans/{id}/movements`.',
  })
  @ApiLoanId()
  @ApiOkResponse({ description: 'El préstamo', type: LoanResponseDto })
  @ApiLoanNotFound()
  async get(
    @CurrentUser() user: User,
    @LoanId() id: string,
  ): Promise<LoanResponseDto> {
    return LoanResponseDto.from(await this.loans.get(user.id, id), today());
  }

  @Patch(':id')
  @Throttle(EMAIL_LIMIT)
  @ApiOperation({
    summary: 'Corregir un préstamo',
    description: `Cambia solo los campos que envíes. Para quitar el interés o la descripción, envíalos como \`null\`. Si cambias el monto, el interés o la fecha, la deuda se recalcula desde el inicio. Para cambiar a la otra persona, envía \`person\` completo o \`email\`: uno reemplaza al otro. Máximo 10 peticiones por minuto.

Un préstamo cancelado ya no se puede corregir si tiene algún pago registrado hace más de 3 meses.

El total no puede quedar por debajo de lo ya pagado. Para registrar un pago, o que se prestó más dinero, no cambies el monto: usa \`POST /api/v1/loans/{id}/movements\`.`,
  })
  @ApiLoanId()
  @ApiOkResponse({
    description: 'El préstamo ya corregido',
    type: LoanResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    INVALID_PAYMENT_DATE,
    INTEREST_PERIOD_REQUIRED,
    INVALID_COUNTERPARTY,
    USER_NOT_FOUND,
    {
      summary: 'Hay movimientos anteriores a la fecha nueva',
      ...INVALID_MOVEMENT_DATE,
    },
    {
      summary: 'La deuda quedaría en menos de lo ya pagado',
      ...LOAN_BELOW_PAID,
    },
    INVALID_SAVINGS_PAYMENT,
    INVALID_BANK_ACCOUNT_PAYMENT,
  )
  @ApiRecordLock(
    'El préstamo está cancelado y tiene pagos registrados hace más de 3 meses',
  )
  @ApiLoanNotFound()
  async update(
    @CurrentUser() user: User,
    @LoanId() id: string,
    @Body() body: UpdateLoanDto,
  ): Promise<LoanResponseDto> {
    return LoanResponseDto.from(
      await this.loans.update(user.id, id, body),
      today(),
    );
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar un préstamo',
    description:
      'Lo borra para siempre, junto con sus movimientos. Si ya se pagó no hace falta eliminarlo: queda como `paid`, y ya no se puede eliminar si tiene algún pago registrado hace más de 3 meses.',
  })
  @ApiLoanId()
  @ApiOkResponse({ description: 'Préstamo eliminado; `data` es `null`' })
  @ApiRecordLock(
    'El préstamo está cancelado y tiene pagos registrados hace más de 3 meses',
  )
  @ApiLoanNotFound()
  async delete(@CurrentUser() user: User, @LoanId() id: string): Promise<void> {
    await this.loans.delete(user.id, id);
    await this.attachments.purge();
  }

  @Post(':id/movements')
  @ApiOperation({
    summary: 'Registrar un pago o más dinero prestado',
    description: `Con \`payment\` baja la deuda. Con \`addition\` sube, porque se prestó más dinero. Sirve igual si debes tú o si te deben a ti.

- Un pago no puede ser mayor que lo que se debía ese día. Cuando no falta nada, el préstamo pasa a \`paid\`.
- Si se paga más que la cuota, \`extraAmount\` guarda cuánto fue de más. Ese extra adelanta cuotas, salvo que lo mandes solo a capital con \`principalAmount\`: con una cuota de $50.00, un pago de $70.00 con \`"principalAmount": "20.00"\`.
- Para cancelar toda la deuda, usa \`POST /api/v1/loans/{id}/payoff\`.
- El interés del mes se cobra antes que los movimientos de ese mismo día.
- Si se presta más en un préstamo ya pagado, vuelve a \`pending\`.
- Si pagas lo que debes desde una cuenta de ahorro, envía su \`id\` en \`savingsAccountId\`, o en \`bankAccountId\` si es corriente o simplificada: el monto se descuenta de ella con un retiro que se registra solo.
- Repetir la petición registra otro movimiento.`,
  })
  @ApiLoanId()
  @ApiCreatedResponse({
    description: 'Movimiento registrado',
    type: LoanMovementResponseDto,
  })
  @ApiInvalidBody(
    [
      'type must be one of the following values: addition, payment',
      AMOUNT_DETAIL,
      DATE_DETAIL,
    ],
    {
      summary: 'Pago mayor que lo que falta, o más a capital que el capital',
      message: 'Payment is more than what is left to pay',
      code: 'PAYMENT_EXCEEDS_LOAN',
    },
    { summary: 'Fecha anterior al préstamo', ...INVALID_MOVEMENT_DATE },
    {
      summary: 'Más a capital que el pago, o no es un pago',
      message: 'Principal amount must be part of a payment',
      code: 'INVALID_PRINCIPAL_AMOUNT',
    },
    INVALID_SAVINGS_PAYMENT,
    INVALID_BANK_ACCOUNT_PAYMENT,
    ...SAVINGS_PAYMENT_ERRORS,
  )
  @ApiLoanNotFound()
  async addMovement(
    @CurrentUser() user: User,
    @LoanId() id: string,
    @Body() body: CreateLoanMovementDto,
  ): Promise<LoanMovementResponseDto> {
    return LoanMovementResponseDto.from(
      await this.loans.addMovement(user.id, id, body),
    );
  }

  @Post(':id/payoff')
  @ApiOperation({
    summary: 'Cancelar la deuda total',
    description: `Registra un pago por todo lo que se debe en \`date\`, con el interés cobrado hasta ese día, y el préstamo queda como \`paid\`. No hace falta enviar el monto: la respuesta lo trae.

Si te equivocas, elimina ese pago en \`DELETE /api/v1/loans/{id}/movements/{movementId}\`.`,
  })
  @ApiLoanId()
  @ApiCreatedResponse({
    description: 'El pago que canceló la deuda',
    type: LoanMovementResponseDto,
  })
  @ApiInvalidBody(
    [DATE_DETAIL],
    {
      summary: 'Ya no se debía nada ese día',
      message: 'Nothing is owed on that date',
      code: 'LOAN_ALREADY_PAID',
    },
    { summary: 'Fecha anterior al préstamo', ...INVALID_MOVEMENT_DATE },
    {
      summary: 'Hay pagos posteriores a esa fecha',
      message: 'Payment is more than what is left to pay',
      code: 'PAYMENT_EXCEEDS_LOAN',
    },
    INVALID_SAVINGS_PAYMENT,
    INVALID_BANK_ACCOUNT_PAYMENT,
    ...SAVINGS_PAYMENT_ERRORS,
  )
  @ApiLoanNotFound()
  async payOff(
    @CurrentUser() user: User,
    @LoanId() id: string,
    @Body() body: LoanPayoffDto,
  ): Promise<LoanMovementResponseDto> {
    return LoanMovementResponseDto.from(
      await this.loans.payOff(user.id, id, body),
    );
  }

  @Get(':id/movements')
  @ApiOperation({
    summary: 'Listar los movimientos de un préstamo',
    description:
      'Devuelve los pagos y el dinero prestado después, por páginas y por fecha, del más reciente al más antiguo; los del mismo día, del último registrado al primero.',
  })
  @ApiLoanId()
  @ApiPage(LoanMovementResponseDto, 'Una página de movimientos')
  @ApiLoanNotFound()
  async listMovements(
    @CurrentUser() user: User,
    @LoanId() id: string,
    @Query() query: ListLoanMovementsQueryDto,
  ): Promise<Page<LoanMovementResponseDto>> {
    const page = await this.loans.listMovements(user.id, id, query);
    const attachments = await this.attachments.ofOwners(
      'loanMovementId',
      page.items.map((movement) => movement.id),
    );
    return page.map((movement) =>
      LoanMovementResponseDto.from(movement, attachments.get(movement.id)),
    );
  }

  @Delete(':id/movements/:movementId')
  @ApiOperation({
    summary: 'Eliminar un movimiento de un préstamo',
    description:
      'Lo borra para siempre y recalcula la deuda. Para corregir un movimiento, elimínalo y regístralo de nuevo. Si el préstamo está cancelado, un pago solo se puede eliminar durante los 3 meses siguientes a registrarlo.',
  })
  @ApiLoanId()
  @ApiParam({
    name: 'movementId',
    description: 'El `id` del movimiento',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({ description: 'Movimiento eliminado; `data` es `null`' })
  @ApiRecordLock(
    'El préstamo está cancelado y el pago se registró hace más de 3 meses',
  )
  @ApiError(
    HttpStatus.BAD_REQUEST,
    'Sin ese dinero prestado, la deuda quedaría en menos de lo ya pagado. Elimina antes los pagos que sobran.',
    [{ summary: 'Hay pagos que lo cubren', ...LOAN_BELOW_PAID }],
  )
  @ApiError(
    HttpStatus.NOT_FOUND,
    'No existe el préstamo o no tiene ese movimiento, o es de otro usuario',
    [
      LOAN_NOT_FOUND,
      { summary: 'Movimiento no encontrado', message: 'Movement not found' },
    ],
  )
  async deleteMovement(
    @CurrentUser() user: User,
    @LoanId() id: string,
    @MovementId() movementId: string,
  ): Promise<void> {
    await this.loans.deleteMovement(user.id, id, movementId);
    await this.attachments.purge();
  }
}
