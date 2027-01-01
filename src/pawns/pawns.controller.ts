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
import { AttachmentsService } from '../attachments/attachments.service.js';
import {
  ApiError,
  ApiInvalidBody,
  ApiRateLimited,
  ApiSession,
} from '../common/openapi/api-error.decorator.js';
import { ApiPage } from '../common/pagination/api-page.decorator.js';
import { PageQueryDto } from '../common/pagination/page-query.dto.js';
import { Page } from '../common/pagination/page.js';
import { ApiRecordLock } from '../common/record-lock.js';
import { today } from '../common/today.js';
import { SAVINGS_PAYMENT_ERRORS } from '../savings/savings-errors.js';
import { User } from '../users/user.entity.js';
import {
  ForfeitPawnDto,
  RedeemPawnDto,
  ReopenPawnDto,
} from './dto/close-pawn.dto.js';
import { CreatePawnPaymentDto } from './dto/create-pawn-payment.dto.js';
import { CreatePawnDto } from './dto/create-pawn.dto.js';
import { ListPawnsQueryDto } from './dto/list-pawns-query.dto.js';
import { PawnPaymentResponseDto } from './dto/pawn-payment-response.dto.js';
import { PawnResponseDto } from './dto/pawn-response.dto.js';
import { UpdatePawnDto } from './dto/update-pawn.dto.js';
import {
  pawnNotFound,
  pawnPaymentNotFound,
  PawnsService,
  PawnWithPayments,
} from './pawns.service.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const PawnId = (): ParameterDecorator =>
  Param('id', new ParseUUIDPipe({ exceptionFactory: pawnNotFound }));

function PaymentId(): ParameterDecorator {
  const pipe = new ParseUUIDPipe({ exceptionFactory: pawnPaymentNotFound });
  return Param('paymentId', pipe);
}

const ApiPawnId = (): MethodDecorator =>
  ApiParam({
    name: 'id',
    description: 'El `id` del empeño',
    schema: { type: 'string', format: 'uuid' },
  });

const PAWN_NOT_FOUND = {
  summary: 'Empeño no encontrado',
  message: 'Pawn not found',
};

const ApiPawnNotFound = (): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe un empeño con ese `id`, o es de otro usuario',
    [PAWN_NOT_FOUND],
  );

const AMOUNT_DETAIL =
  'amount must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"';
const DATE_DETAIL = 'date must be a valid date (YYYY-MM-DD)';
const DUE_DATE_DETAIL = 'dueDate must be a valid date (YYYY-MM-DD)';
const INVALID_DUE_DATE = {
  summary: 'Fecha límite anterior al empeño',
  message: 'Due date is before the pawn date',
  code: 'INVALID_DUE_DATE',
};
const INVALID_PAYMENT_DATE = {
  summary: 'Pago anterior al empeño o posterior a su fecha límite',
  message: 'A payment is before the pawn or after its due date',
  code: 'INVALID_PAWN_PAYMENT_DATE',
};
const PAYMENT_COVERS_PAWN = {
  summary: 'Los pagos cubren todo lo que se debía',
  message: 'Payments cover all that is owed: redeem the pawn',
  code: 'PAYMENT_COVERS_PAWN',
};
const INVALID_CLOSING_DATE = {
  message: 'Date is out of the dates of the pawn',
  code: 'INVALID_CLOSING_DATE',
};
const PAWN_CLOSED = { message: 'The pawn is closed', code: 'PAWN_CLOSED' };
const OLD_CLOSING = 'El empeño se cerró hace más de 3 meses';

const toResponse = ({ pawn, payments }: PawnWithPayments): PawnResponseDto =>
  PawnResponseDto.from(pawn, payments, today());

@ApiTags('pawns')
@ApiSession()
@ApiRateLimited()
@Controller('pawns')
export class PawnsController {
  constructor(
    private readonly pawns: PawnsService,
    private readonly attachments: AttachmentsService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Registrar un empeño',
    description: `Guarda un artículo empeñado a nombre de quien inició sesión.

- \`amount\` es lo que te prestaron, y \`dueDate\`, el último día para recuperar el artículo.
- El interés es opcional y mensual. Con $200.00 al 10 %, cada mes que empieza se suman $20.00.
- No crea un ingreso: el monto suma en \`loansIn\` del balance mientras siga empeñado. Con \`affectsBalance: false\` no cuenta.
- Si pasa \`dueDate\` y sigue empeñado, se da por perdido solo, y el monto pasa a ser un ingreso extra de ese mes. Si registras uno que ya venció, queda así desde el inicio.
- Si la casa de empeño te descontó una comisión, regístrala como un gasto en \`POST /api/v1/transactions\`.
- Repetir la petición crea otro empeño.`,
  })
  @ApiCreatedResponse({
    description: 'Empeño registrado',
    type: PawnResponseDto,
  })
  @ApiInvalidBody([AMOUNT_DETAIL, DATE_DETAIL], INVALID_DUE_DATE)
  async create(
    @CurrentUser() user: User,
    @Body() body: CreatePawnDto,
  ): Promise<PawnResponseDto> {
    return toResponse(await this.pawns.create(user.id, body));
  }

  @Get()
  @ApiOperation({
    summary: 'Listar mis empeños',
    description: `Devuelve los empeños de quien inició sesión, por páginas. Van por fecha, del más reciente al más antiguo; los del mismo día, del último registrado al primero.

- Para ver solo los que aún puedes recuperar: \`?status=active\`.
- Al pasar de página, repite el mismo filtro.`,
  })
  @ApiPage(PawnResponseDto, 'Una página de empeños')
  async list(
    @CurrentUser() user: User,
    @Query() query: ListPawnsQueryDto,
  ): Promise<Page<PawnResponseDto>> {
    return (await this.pawns.list(user.id, query)).map(toResponse);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ver un empeño',
    description:
      'Devuelve un empeño de quien inició sesión, con lo pagado y lo que falta hoy para recuperar el artículo. Sus pagos están en `GET /api/v1/pawns/{id}/payments`.',
  })
  @ApiPawnId()
  @ApiOkResponse({ description: 'El empeño', type: PawnResponseDto })
  @ApiPawnNotFound()
  async get(
    @CurrentUser() user: User,
    @PawnId() id: string,
  ): Promise<PawnResponseDto> {
    return toResponse(await this.pawns.get(user.id, id));
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Corregir un empeño o darle prórroga',
    description: `Cambia solo los campos que envíes. Para quitar la casa de empeño, el interés o la descripción, envíalos como \`null\`.

- Si te dieron una prórroga, envía la nueva \`dueDate\`.
- Si cambias el monto, el interés o la fecha, lo que falta se recalcula desde el inicio.
- Si ya se recuperó o se dio por perdido, solo se pueden cambiar el artículo, la casa de empeño y la descripción. Para lo demás, usa antes \`POST /api/v1/pawns/{id}/reopen\`.`,
  })
  @ApiPawnId()
  @ApiOkResponse({
    description: 'El empeño ya corregido',
    type: PawnResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    INVALID_DUE_DATE,
    INVALID_PAYMENT_DATE,
    PAYMENT_COVERS_PAWN,
  )
  @ApiRecordLock(`${OLD_CLOSING}, o está cerrado y el cambio pide reabrirlo`, {
    summary: 'Ya se recuperó o se dio por perdido',
    ...PAWN_CLOSED,
  })
  @ApiPawnNotFound()
  async update(
    @CurrentUser() user: User,
    @PawnId() id: string,
    @Body() body: UpdatePawnDto,
  ): Promise<PawnResponseDto> {
    return toResponse(await this.pawns.update(user.id, id, body));
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar un empeño',
    description:
      'Lo borra para siempre, con sus pagos y con su ingreso extra si lo tenía. Si recuperaste o perdiste el artículo no lo elimines: usa `redeem` o `forfeit`.',
  })
  @ApiPawnId()
  @ApiOkResponse({ description: 'Empeño eliminado; `data` es `null`' })
  @ApiRecordLock(OLD_CLOSING)
  @ApiPawnNotFound()
  async delete(@CurrentUser() user: User, @PawnId() id: string): Promise<void> {
    await this.pawns.delete(user.id, id);
    await this.attachments.purge();
  }

  @Post(':id/redeem')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Recuperar el artículo',
    description: `Registra el pago final y el empeño queda como \`redeemed\`.

- Sin \`amount\`, el pago es por lo que faltaba en \`date\`. Si la casa de empeño cobró otra cantidad, envíala.
- Deja de contar en el balance por completo, como un préstamo cancelado.
- También sirve si el empeño ya se había dado por perdido, por ejemplo si pagaste a tiempo y lo registras después de que venció: se quita el ingreso extra.
- Si lo pagas desde una cuenta de ahorro, envía su \`id\` en \`savingsAccountId\`, o en \`bankAccountId\` si es corriente o simplificada: el monto se descuenta de ella con un retiro que se registra solo.
- Si te equivocas, usa \`POST /api/v1/pawns/{id}/reopen\`.`,
  })
  @ApiPawnId()
  @ApiOkResponse({ description: 'El empeño recuperado', type: PawnResponseDto })
  @ApiInvalidBody(
    [DATE_DETAIL],
    {
      summary: 'Fecha anterior al empeño o a su último pago',
      ...INVALID_CLOSING_DATE,
    },
    ...SAVINGS_PAYMENT_ERRORS,
  )
  @ApiRecordLock(`${OLD_CLOSING}, o ya se recuperó`, {
    summary: 'Ya se recuperó',
    ...PAWN_CLOSED,
  })
  @ApiPawnNotFound()
  async redeem(
    @CurrentUser() user: User,
    @PawnId() id: string,
    @Body() body: RedeemPawnDto,
  ): Promise<PawnResponseDto> {
    return toResponse(await this.pawns.redeem(user.id, id, body));
  }

  @Post(':id/forfeit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Dar el artículo por perdido',
    description: `Úsalo si decides no recuperarlo antes de que venza. El empeño queda como \`forfeited\` y su monto pasa a ser un ingreso extra del mes de \`date\`.

- El ingreso aparece en \`GET /api/v1/transactions\` con su \`pawnId\`. El monto deja de contar en el mes en que lo recibiste, así que no suma dos veces.
- Lo que ya pagaste sigue restando en los meses en que lo pagaste.
- Al pasar \`dueDate\` ocurre solo, con esa fecha.
- Si te equivocas, usa \`POST /api/v1/pawns/{id}/reopen\`.`,
  })
  @ApiPawnId()
  @ApiOkResponse({
    description: 'El empeño dado por perdido',
    type: PawnResponseDto,
  })
  @ApiInvalidBody([DATE_DETAIL], {
    summary: 'Fecha anterior al último pago, o posterior a la fecha límite',
    ...INVALID_CLOSING_DATE,
  })
  @ApiRecordLock(`${OLD_CLOSING}, o ya se dio por perdido`, {
    summary: 'Ya se dio por perdido',
    ...PAWN_CLOSED,
  })
  @ApiPawnNotFound()
  async forfeit(
    @CurrentUser() user: User,
    @PawnId() id: string,
    @Body() body: ForfeitPawnDto,
  ): Promise<PawnResponseDto> {
    const pawn = await this.pawns.forfeit(user.id, id, body);
    await this.attachments.purge();
    return toResponse(pawn);
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reabrir un empeño',
    description: `Deshace \`redeem\`, \`forfeit\` o el vencimiento: el artículo vuelve a estar empeñado. Se eliminan el pago final o el ingreso extra, con su comprobante; los demás pagos se conservan.

Si renovaste el empeño y ya venció aquí, envía la nueva \`dueDate\`. Es obligatoria cuando la que tenía ya pasó, porque volvería a darse por perdido.`,
  })
  @ApiPawnId()
  @ApiOkResponse({ description: 'El empeño reabierto', type: PawnResponseDto })
  @ApiInvalidBody(
    [DUE_DATE_DETAIL],
    {
      summary: 'La fecha límite ya pasó',
      message: 'Send a due date that has not passed',
      code: 'DUE_DATE_PASSED',
    },
    INVALID_DUE_DATE,
    INVALID_PAYMENT_DATE,
  )
  @ApiRecordLock(`${OLD_CLOSING}, o sigue empeñado`, {
    summary: 'Sigue empeñado',
    message: 'The pawn is not closed',
    code: 'PAWN_NOT_CLOSED',
  })
  @ApiPawnNotFound()
  async reopen(
    @CurrentUser() user: User,
    @PawnId() id: string,
    @Body() body: ReopenPawnDto,
  ): Promise<PawnResponseDto> {
    const pawn = await this.pawns.reopen(user.id, id, body);
    await this.attachments.purge();
    return toResponse(pawn);
  }

  @Post(':id/payments')
  @ApiOperation({
    summary: 'Registrar un pago de un empeño',
    description: `Registra lo que pagaste sin recuperar todavía el artículo. Cubre primero el interés pendiente y luego el capital.

- No cambia la fecha límite: si pagaste para renovar, envía también la nueva \`dueDate\` en \`PATCH /api/v1/pawns/{id}\`.
- Para pagar todo lo que falta, usa \`POST /api/v1/pawns/{id}/redeem\`.
- Si ya se dio por perdido, todavía puedes registrar los pagos que hiciste antes.
- Si lo pagas desde una cuenta de ahorro, envía su \`id\` en \`savingsAccountId\`, o en \`bankAccountId\` si es corriente o simplificada: el monto se descuenta de ella con un retiro que se registra solo.
- Repetir la petición registra otro pago.`,
  })
  @ApiPawnId()
  @ApiCreatedResponse({
    description: 'Pago registrado',
    type: PawnPaymentResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    INVALID_PAYMENT_DATE,
    PAYMENT_COVERS_PAWN,
    ...SAVINGS_PAYMENT_ERRORS,
  )
  @ApiRecordLock(`${OLD_CLOSING}, o ya se recuperó`, {
    summary: 'Ya se recuperó',
    ...PAWN_CLOSED,
  })
  @ApiPawnNotFound()
  async addPayment(
    @CurrentUser() user: User,
    @PawnId() id: string,
    @Body() body: CreatePawnPaymentDto,
  ): Promise<PawnPaymentResponseDto> {
    return PawnPaymentResponseDto.from(
      await this.pawns.addPayment(user.id, id, body),
    );
  }

  @Get(':id/payments')
  @ApiOperation({
    summary: 'Listar los pagos de un empeño',
    description:
      'Devuelve los pagos por páginas y por fecha, del más reciente al más antiguo; los del mismo día, del último registrado al primero. El que recuperó el artículo trae `isRedemption: true`.',
  })
  @ApiPawnId()
  @ApiPage(PawnPaymentResponseDto, 'Una página de pagos')
  @ApiPawnNotFound()
  async listPayments(
    @CurrentUser() user: User,
    @PawnId() id: string,
    @Query() query: PageQueryDto,
  ): Promise<Page<PawnPaymentResponseDto>> {
    const page = await this.pawns.listPayments(user.id, id, query);
    const attachments = await this.attachments.ofOwners(
      'pawnPaymentId',
      page.items.map((payment) => payment.id),
    );
    return page.map((payment) =>
      PawnPaymentResponseDto.from(payment, attachments.get(payment.id)),
    );
  }

  @Delete(':id/payments/:paymentId')
  @ApiOperation({
    summary: 'Eliminar un pago de un empeño',
    description:
      'Lo borra para siempre y recalcula lo que falta. Para corregir un pago, elimínalo y regístralo de nuevo. Si ya se recuperó el artículo, usa antes `POST /api/v1/pawns/{id}/reopen`.',
  })
  @ApiPawnId()
  @ApiParam({
    name: 'paymentId',
    description: 'El `id` del pago',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({ description: 'Pago eliminado; `data` es `null`' })
  @ApiRecordLock(`${OLD_CLOSING}, o ya se recuperó`, {
    summary: 'Ya se recuperó',
    ...PAWN_CLOSED,
  })
  @ApiError(
    HttpStatus.NOT_FOUND,
    'No existe el empeño o no tiene ese pago, o es de otro usuario',
    [
      PAWN_NOT_FOUND,
      { summary: 'Pago no encontrado', message: 'Payment not found' },
    ],
  )
  async deletePayment(
    @CurrentUser() user: User,
    @PawnId() id: string,
    @PaymentId() paymentId: string,
  ): Promise<void> {
    await this.pawns.deletePayment(user.id, id, paymentId);
    await this.attachments.purge();
  }
}
