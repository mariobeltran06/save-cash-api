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
import { PageQueryDto } from '../common/pagination/page-query.dto.js';
import { Page } from '../common/pagination/page.js';
import { ApiRecordLock } from '../common/record-lock.js';
import { today } from '../common/today.js';
import { User } from '../users/user.entity.js';
import type { CardSums } from './card-statement.js';
import type { CreditCard } from './credit-card.entity.js';
import {
  cardNotFound,
  cardPaymentNotFound,
  CreditCardsService,
  rewardNotFound,
} from './credit-cards.service.js';
import { CardPaymentResponseDto } from './dto/card-payment-response.dto.js';
import {
  CardRewardResponseDto,
  CreateCardRewardDto,
  ListCardRewardsQueryDto,
} from './dto/card-reward.dto.js';
import { CreateCardPaymentDto } from './dto/create-card-payment.dto.js';
import { CreateCreditCardDto } from './dto/create-credit-card.dto.js';
import { CreditCardResponseDto } from './dto/credit-card-response.dto.js';
import { ListCreditCardsQueryDto } from './dto/list-credit-cards-query.dto.js';
import { UpdateCreditCardDto } from './dto/update-credit-card.dto.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const CardId = (): ParameterDecorator =>
  Param('id', new ParseUUIDPipe({ exceptionFactory: cardNotFound }));

function PaymentId(): ParameterDecorator {
  const pipe = new ParseUUIDPipe({ exceptionFactory: cardPaymentNotFound });
  return Param('paymentId', pipe);
}

function RewardId(): ParameterDecorator {
  const pipe = new ParseUUIDPipe({ exceptionFactory: rewardNotFound });
  return Param('rewardId', pipe);
}

const ApiCardId = (): MethodDecorator =>
  ApiParam({
    name: 'id',
    description: 'El `id` de la tarjeta',
    schema: { type: 'string', format: 'uuid' },
  });

const CARD_NOT_FOUND = {
  summary: 'Tarjeta no encontrada',
  message: 'Credit card not found',
};

const ApiCardNotFound = (): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe una tarjeta con ese `id`, o es de otro usuario',
    [CARD_NOT_FOUND],
  );

const LIMIT_DETAIL =
  'creditLimit must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"';
const AMOUNT_DETAIL =
  'amount must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"';
const DATE_DETAIL = 'date must be a valid date (YYYY-MM-DD)';
const BANK_NOT_FOUND = {
  summary: 'El banco no está en el listado',
  message: 'Bank not found',
  code: 'BANK_NOT_FOUND',
};

const REWARDS_EXCEEDED = {
  summary: 'Se usa más de lo que se ha ganado',
  message: 'More rewards were redeemed than earned',
  code: 'REWARDS_EXCEEDED',
};
const BROKEN_RULES = [
  BANK_NOT_FOUND,
  {
    summary: 'Seguro sin monto, o monto sin decir si es mensual o anual',
    message: 'Insurance needs both a frequency and an amount',
    code: 'INVALID_CARD_INSURANCE',
  },
  {
    summary: 'Sobregiro con tasa y monto a la vez',
    message: 'Overdraft is either a rate or an amount',
    code: 'INVALID_OVERDRAFT',
  },
];

@ApiTags('credit-cards')
@ApiSession()
@ApiRateLimited()
@Controller('credit-cards')
export class CreditCardsController {
  constructor(
    private readonly cards: CreditCardsService,
    private readonly attachments: AttachmentsService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Registrar una tarjeta de crédito',
    description: `Guarda una tarjeta a nombre de quien inició sesión.

- El banco se elige en \`GET /api/v1/banks\`.
- Envía el límite, la tasa anual, el día de corte y el día límite de pago. Las fechas de cada mes se calculan solas.
- Son opcionales el pago mínimo, la tasa de mora, el sobregiro (una tasa o un monto) y el seguro (mensual, anual o ninguno).
- Si ya debías algo, envíalo en \`initialBalance\`.
- No envíes el número completo, el vencimiento ni el CVV: solo se guardan los últimos 4 dígitos, y son opcionales.
- Para registrar una compra usa \`POST /api/v1/transactions\` con \`creditCardId\`.
- Repetir la petición crea otra tarjeta.`,
  })
  @ApiCreatedResponse({
    description: 'Tarjeta registrada',
    type: CreditCardResponseDto,
  })
  @ApiInvalidBody([LIMIT_DETAIL, DATE_DETAIL], ...BROKEN_RULES)
  async create(
    @CurrentUser() user: User,
    @Body() body: CreateCreditCardDto,
  ): Promise<CreditCardResponseDto> {
    return this.withSums(await this.cards.create(user.id, body));
  }

  @Get()
  @ApiOperation({
    summary: 'Listar mis tarjetas de crédito',
    description: `Devuelve las tarjetas de quien inició sesión, por páginas, con lo que se debe hoy en cada una. Van por \`date\`, de la más reciente a la más antigua.

- Los filtros se pueden combinar: \`?bankId=banco-agricola&status=active\`.
- Al pasar de página, repite los mismos filtros.`,
  })
  @ApiPage(CreditCardResponseDto, 'Una página de tarjetas')
  async list(
    @CurrentUser() user: User,
    @Query() query: ListCreditCardsQueryDto,
  ): Promise<Page<CreditCardResponseDto>> {
    const page = await this.cards.list(user.id, query);
    const day = today();
    const sums = await this.cards.sumsOf(page.items, day);
    return page.map((card) => respond(card, sums, day));
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ver una tarjeta de crédito',
    description: `Devuelve una tarjeta de quien inició sesión, con lo que se debe hoy, el crédito disponible, y cuánto falta pagar del último estado de cuenta y hasta cuándo.

Los movimientos con fecha futura cuentan al llegar su día. Las compras de la tarjeta están en \`GET /api/v1/transactions?creditCardId={id}\`.`,
  })
  @ApiCardId()
  @ApiOkResponse({ description: 'La tarjeta', type: CreditCardResponseDto })
  @ApiCardNotFound()
  async get(
    @CurrentUser() user: User,
    @CardId() id: string,
  ): Promise<CreditCardResponseDto> {
    return this.withSums(await this.cards.get(user.id, id));
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Corregir una tarjeta de crédito',
    description: `Cambia solo los campos que envíes. Si dejas de usarla, envía \`"status": "closed"\`.`,
  })
  @ApiCardId()
  @ApiOkResponse({
    description: 'La tarjeta ya corregida',
    type: CreditCardResponseDto,
  })
  @ApiInvalidBody([LIMIT_DETAIL, DATE_DETAIL], ...BROKEN_RULES)
  @ApiCardNotFound()
  async update(
    @CurrentUser() user: User,
    @CardId() id: string,
    @Body() body: UpdateCreditCardDto,
  ): Promise<CreditCardResponseDto> {
    return this.withSums(await this.cards.update(user.id, id, body));
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar una tarjeta de crédito',
    description:
      'La borra para siempre, junto con sus pagos y recompensas. Sus compras quedan como gastos sin tarjeta. No se puede si tiene algún movimiento o pago registrado hace más de 3 meses: en ese caso, ciérrala con `"status": "closed"`.',
  })
  @ApiCardId()
  @ApiOkResponse({ description: 'Tarjeta eliminada; `data` es `null`' })
  @ApiRecordLock(
    'La tarjeta tiene movimientos o pagos registrados hace más de 3 meses',
  )
  @ApiCardNotFound()
  async delete(@CurrentUser() user: User, @CardId() id: string): Promise<void> {
    await this.cards.delete(user.id, id);
    await this.attachments.purge();
  }

  @Post(':id/payments')
  @ApiOperation({
    summary: 'Registrar un pago a la tarjeta',
    description: `Registra lo que le pagaste al banco, y baja lo que debes.

- En \`type\` va qué pagaste: el mínimo (\`minimum\`), de contado (\`statement\`), toda la deuda (\`total\`) u otro monto (\`other\`). Salvo con \`other\`, puedes omitir \`amount\` y la API lo calcula para ese día.
- No es un gasto. En el balance solo resta, dentro de \`loansOut\`, lo que no cubra gastos registrados con la tarjeta hasta ese día: si pagas $100.00 y hay $80.00 en gastos sin pagar, resta $20.00.
- Si pagas más de lo que debes, queda saldo a favor.
- El seguro, los intereses, la mora y el sobregiro se registran aparte, como un gasto con \`creditCardId\`. Si no lo haces, igual restan del balance al pagarlos, pero \`balance\` queda en menos de lo que debes.
- Repetir la petición registra otro pago.`,
  })
  @ApiCardId()
  @ApiCreatedResponse({
    description: 'Pago registrado',
    type: CardPaymentResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    {
      summary:
        'Falta el monto: el pago es `other`, o la tarjeta no tiene mínimo',
      message: 'Amount is required for this payment',
      code: 'PAYMENT_AMOUNT_REQUIRED',
    },
    {
      summary: 'No se envió el monto y no se debía nada ese día',
      message: 'Nothing is owed on that date',
      code: 'NOTHING_TO_PAY',
    },
  )
  @ApiCardNotFound()
  async addPayment(
    @CurrentUser() user: User,
    @CardId() id: string,
    @Body() body: CreateCardPaymentDto,
  ): Promise<CardPaymentResponseDto> {
    return CardPaymentResponseDto.from(
      await this.cards.addPayment(user.id, id, body),
    );
  }

  @Get(':id/payments')
  @ApiOperation({
    summary: 'Listar los pagos de una tarjeta',
    description:
      'Devuelve los pagos por páginas y por fecha, del más reciente al más antiguo; los del mismo día, del último registrado al primero.',
  })
  @ApiCardId()
  @ApiPage(CardPaymentResponseDto, 'Una página de pagos')
  @ApiCardNotFound()
  async listPayments(
    @CurrentUser() user: User,
    @CardId() id: string,
    @Query() query: PageQueryDto,
  ): Promise<Page<CardPaymentResponseDto>> {
    const page = await this.cards.listPayments(user.id, id, query);
    const attachments = await this.attachments.ofOwners(
      'creditCardPaymentId',
      page.items.map((payment) => payment.id),
    );
    return page.map((payment) =>
      CardPaymentResponseDto.from(payment, attachments.get(payment.id)),
    );
  }

  @Delete(':id/payments/:paymentId')
  @ApiOperation({
    summary: 'Eliminar un pago',
    description:
      'Lo borra para siempre, y vuelve a subir lo que debes. Para corregir un pago, elimínalo y regístralo de nuevo. Solo se puede durante los 3 meses siguientes a registrarlo.',
  })
  @ApiCardId()
  @ApiParam({
    name: 'paymentId',
    description: 'El `id` del pago',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({ description: 'Pago eliminado; `data` es `null`' })
  @ApiRecordLock('El pago se registró hace más de 3 meses')
  @ApiError(
    HttpStatus.NOT_FOUND,
    'No existe la tarjeta o no tiene ese pago, o es de otro usuario',
    [
      CARD_NOT_FOUND,
      { summary: 'Pago no encontrado', message: 'Payment not found' },
    ],
  )
  async deletePayment(
    @CurrentUser() user: User,
    @CardId() id: string,
    @PaymentId() paymentId: string,
  ): Promise<void> {
    await this.cards.deletePayment(user.id, id, paymentId);
    await this.attachments.purge();
  }

  @Post(':id/rewards')
  @ApiOperation({
    summary: 'Registrar cashback, puntos o millas',
    description: `Registra las recompensas que ganaste (\`earned\`) o que usaste o se vencieron (\`redeemed\`). El total que queda está en \`rewards\` de la tarjeta.

- No cambia lo que debes ni el balance del mes.
- El cashback es dinero cuando te lo entregan: entonces regístralo también como un ingreso en \`POST /api/v1/transactions\`, con \`creditCardId\` si te lo abonaron a la tarjeta, o sin él si fue a tu cuenta.
- Repetir la petición registra otra recompensa.`,
  })
  @ApiCardId()
  @ApiCreatedResponse({
    description: 'Recompensa registrada',
    type: CardRewardResponseDto,
  })
  @ApiInvalidBody([AMOUNT_DETAIL, DATE_DETAIL], REWARDS_EXCEEDED)
  @ApiCardNotFound()
  async addReward(
    @CurrentUser() user: User,
    @CardId() id: string,
    @Body() body: CreateCardRewardDto,
  ): Promise<CardRewardResponseDto> {
    return CardRewardResponseDto.from(
      await this.cards.addReward(user.id, id, body),
    );
  }

  @Get(':id/rewards')
  @ApiOperation({
    summary: 'Listar las recompensas de una tarjeta',
    description:
      'Devuelve lo ganado y lo usado por páginas y por fecha, de lo más reciente a lo más antiguo. Se puede filtrar con `type`.',
  })
  @ApiCardId()
  @ApiPage(CardRewardResponseDto, 'Una página de recompensas')
  @ApiCardNotFound()
  async listRewards(
    @CurrentUser() user: User,
    @CardId() id: string,
    @Query() query: ListCardRewardsQueryDto,
  ): Promise<Page<CardRewardResponseDto>> {
    const page = await this.cards.listRewards(user.id, id, query);
    return page.map((reward) => CardRewardResponseDto.from(reward));
  }

  @Delete(':id/rewards/:rewardId')
  @ApiOperation({
    summary: 'Eliminar una recompensa',
    description:
      'La borra para siempre. Para corregirla, elimínala y regístrala de nuevo. Solo se puede durante los 3 meses siguientes a registrarla, y si lo ya usado no queda en más de lo ganado.',
  })
  @ApiCardId()
  @ApiParam({
    name: 'rewardId',
    description: 'El `id` de la recompensa',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({ description: 'Recompensa eliminada; `data` es `null`' })
  @ApiError(HttpStatus.BAD_REQUEST, 'Ya se usó más de lo que quedaría', [
    REWARDS_EXCEEDED,
  ])
  @ApiRecordLock('La recompensa se registró hace más de 3 meses')
  @ApiError(
    HttpStatus.NOT_FOUND,
    'No existe la tarjeta o no tiene esa recompensa, o es de otro usuario',
    [
      CARD_NOT_FOUND,
      { summary: 'Recompensa no encontrada', message: 'Reward not found' },
    ],
  )
  async deleteReward(
    @CurrentUser() user: User,
    @CardId() id: string,
    @RewardId() rewardId: string,
  ): Promise<void> {
    await this.cards.deleteReward(user.id, id, rewardId);
  }

  private async withSums(card: CreditCard): Promise<CreditCardResponseDto> {
    const day = today();
    return respond(card, await this.cards.sumsOf([card], day), day);
  }
}

function respond(
  card: CreditCard,
  sums: Map<string, CardSums>,
  day: string,
): CreditCardResponseDto {
  const cardSums = sums.get(card.id);
  // Deleted by another request in between.
  if (!cardSums) throw cardNotFound();
  return CreditCardResponseDto.from(card, cardSums, day);
}
