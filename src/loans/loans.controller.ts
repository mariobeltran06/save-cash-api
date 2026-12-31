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
import { ApiPage } from '../common/pagination/api-page.decorator.js';
import { Page } from '../common/pagination/page.js';
import { today } from '../common/today.js';
import { User } from '../users/user.entity.js';
import { CreateLoanMovementDto } from './dto/create-loan-movement.dto.js';
import { CreateLoanDto } from './dto/create-loan.dto.js';
import { ListLoanMovementsQueryDto } from './dto/list-loan-movements-query.dto.js';
import { ListLoansQueryDto } from './dto/list-loans-query.dto.js';
import { LoanMovementResponseDto } from './dto/loan-movement-response.dto.js';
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
  @ApiOperation({
    summary: 'Registrar un préstamo familiar',
    description: `Guarda un préstamo a nombre de quien inició sesión.

- Indica quién te prestó, cuánto, el monto de la cuota, cada cuánto se paga y el día de la primera.
- El interés es opcional. Si lo hay, \`interestPeriod\` dice si el porcentaje es mensual o anual.
- Cada mes, el día del préstamo, el interés se suma a la deuda y se calcula sobre lo que aún debes. Con $500.00, al 10 % mensual se suman $50.00 el primer mes; al 12 % anual, $5.00.
- Los pagos, y lo que te presten después, van en \`POST /api/v1/loans/{id}/movements\`.
- No crea un ingreso ni un gasto, y no cambia el balance.
- Repetir la petición crea otro préstamo.`,
  })
  @ApiCreatedResponse({
    description: 'Préstamo registrado',
    type: LoanResponseDto,
  })
  @ApiInvalidBody(
    [
      AMOUNT_DETAIL,
      'frequency must be one of the following values: daily, weekly, biweekly, monthly',
      DATE_DETAIL,
    ],
    INVALID_PAYMENT_DATE,
    INTEREST_PERIOD_REQUIRED,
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
    summary: 'Listar mis préstamos familiares',
    description: `Devuelve los préstamos de quien inició sesión, por páginas. Van por fecha, del más reciente al más antiguo; los del mismo día, del último registrado al primero.

- Para ver solo los que aún debes: \`?status=pending\`.
- Al pasar de página, repite el mismo filtro.`,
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
    summary: 'Ver un préstamo familiar',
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
  @ApiOperation({
    summary: 'Corregir un préstamo familiar',
    description: `Cambia solo los campos que envíes. Para quitar el interés o la descripción, envíalos como \`null\`. Si cambias el monto, el interés o la fecha, la deuda se recalcula desde el inicio.

El total no puede quedar por debajo de lo ya pagado. Para registrar un pago, o que te prestaron más, no cambies el monto: usa \`POST /api/v1/loans/{id}/movements\`.`,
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
    {
      summary: 'Hay movimientos anteriores a la fecha nueva',
      ...INVALID_MOVEMENT_DATE,
    },
    {
      summary: 'La deuda quedaría en menos de lo ya pagado',
      ...LOAN_BELOW_PAID,
    },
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
    summary: 'Eliminar un préstamo familiar',
    description:
      'Lo borra para siempre, junto con sus movimientos. Si ya se pagó no hace falta eliminarlo: queda como `paid`.',
  })
  @ApiLoanId()
  @ApiOkResponse({ description: 'Préstamo eliminado; `data` es `null`' })
  @ApiLoanNotFound()
  async delete(@CurrentUser() user: User, @LoanId() id: string): Promise<void> {
    await this.loans.delete(user.id, id);
    await this.attachments.purge();
  }

  @Post(':id/movements')
  @ApiOperation({
    summary: 'Registrar un pago o más dinero prestado',
    description: `Con \`payment\` baja lo que debes. Con \`addition\` sube la deuda, porque te prestaron más.

- Un pago no puede ser mayor que lo que debías ese día. Cuando no falta nada, el préstamo pasa a \`paid\`.
- Si pagas más que la cuota, \`extraAmount\` guarda cuánto diste de más.
- El interés del mes se cobra antes que los movimientos de ese mismo día.
- Si te prestan más en un préstamo ya pagado, vuelve a \`pending\`.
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
      summary: 'Pago mayor que lo que falta',
      message: 'Payment is more than what is left to pay',
      code: 'PAYMENT_EXCEEDS_LOAN',
    },
    { summary: 'Fecha anterior al préstamo', ...INVALID_MOVEMENT_DATE },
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

  @Get(':id/movements')
  @ApiOperation({
    summary: 'Listar los movimientos de un préstamo',
    description:
      'Devuelve los pagos y lo que te prestaron de más, por páginas y por fecha, del más reciente al más antiguo; los del mismo día, del último registrado al primero.',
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
    const attachments = await this.attachments.ofLoanMovements(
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
      'Lo borra para siempre y recalcula la deuda. Para corregir un movimiento, elimínalo y regístralo de nuevo.',
  })
  @ApiLoanId()
  @ApiParam({
    name: 'movementId',
    description: 'El `id` del movimiento',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({ description: 'Movimiento eliminado; `data` es `null`' })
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
