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
import { SAVINGS_PAYMENT_ERRORS } from '../savings/savings-errors.js';
import { User } from '../users/user.entity.js';
import { BankCreditsService, creditNotFound } from './bank-credits.service.js';
import { paymentNotFound } from './credits.service.js';
import {
  AmortizationQueryDto,
  AmortizationResponseDto,
} from './dto/amortization.dto.js';
import { BankCreditResponseDto } from './dto/bank-credit-response.dto.js';
import { CreateBankCreditDto } from './dto/create-bank-credit.dto.js';
import { CreateCreditPaymentDto } from './dto/create-credit-payment.dto.js';
import { CreditPaymentResponseDto } from './dto/credit-payment-response.dto.js';
import { CreditPayoffDto } from './dto/credit-payoff.dto.js';
import { ListBankCreditsQueryDto } from './dto/list-bank-credits-query.dto.js';
import { UpdateBankCreditDto } from './dto/update-bank-credit.dto.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const CreditId = (): ParameterDecorator =>
  Param('id', new ParseUUIDPipe({ exceptionFactory: creditNotFound }));

function PaymentId(): ParameterDecorator {
  const pipe = new ParseUUIDPipe({ exceptionFactory: paymentNotFound });
  return Param('paymentId', pipe);
}

const ApiCreditId = (): MethodDecorator =>
  ApiParam({
    name: 'id',
    description: 'El `id` del crédito',
    schema: { type: 'string', format: 'uuid' },
  });

const CREDIT_NOT_FOUND = {
  summary: 'Crédito no encontrado',
  message: 'Bank credit not found',
};

const ApiCreditNotFound = (): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe un crédito con ese `id`, o es de otro usuario',
    [CREDIT_NOT_FOUND],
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
    summary: 'Primera cuota anterior al crédito',
    message: 'First payment date is before the credit date',
    code: 'INVALID_PAYMENT_DATE',
  },
  {
    summary: 'Plazo de más de 40 años',
    message: 'Term must be 40 years or less',
    code: 'INVALID_TERM',
  },
  {
    summary: 'El seguro es toda la cuota o más',
    message: 'Insurance must be less than the installment',
    code: 'INVALID_INSURANCE_AMOUNT',
  },
];
const PAYMENT_BEFORE_CREDIT = {
  message: 'A payment is before the credit date',
  code: 'PAYMENT_BEFORE_CREDIT',
};
const PAYMENT_EXCEEDS_CREDIT = {
  message: 'Payment is more than what is left to pay',
  code: 'PAYMENT_EXCEEDS_CREDIT',
};
const LOCKED_CREDIT =
  'El crédito está cancelado y tiene pagos registrados hace más de 3 meses';

@ApiTags('bank-credits')
@ApiSession()
@ApiRateLimited()
@Controller('bank-credits')
export class BankCreditsController {
  constructor(
    private readonly credits: BankCreditsService,
    private readonly attachments: AttachmentsService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Registrar un crédito bancario',
    description: `Guarda un crédito a nombre de quien inició sesión.

- El banco se elige en \`GET /api/v1/banks\`.
- Envía el monto, la tasa anual, el plazo en meses o años, el día en que recibiste el dinero y el de la primera cuota. Las demás cuotas vencen cada mes, ese mismo día.
- Si no envías \`installmentAmount\`, la API calcula una cuota fija.
- Son opcionales el seguro, el interés moratorio, los días en que el banco acepta pagos a capital y qué pasa con ellos: se acorta el plazo o baja la cuota.
- No crea un ingreso, pero sí cambia el balance: el monto suma en el mes de \`date\` y los pagos restan. Con \`affectsBalance: false\` no cuenta, y tampoco cuando queda cancelado.
- Repetir la petición crea otro crédito.`,
  })
  @ApiCreatedResponse({
    description: 'Crédito registrado',
    type: BankCreditResponseDto,
  })
  @ApiInvalidBody([AMOUNT_DETAIL, DATE_DETAIL], ...BROKEN_RULES)
  async create(
    @CurrentUser() user: User,
    @Body() body: CreateBankCreditDto,
  ): Promise<BankCreditResponseDto> {
    return BankCreditResponseDto.from(
      await this.credits.create(user.id, body),
      today(),
    );
  }

  @Get()
  @ApiOperation({
    summary: 'Listar mis créditos bancarios',
    description: `Devuelve los créditos de quien inició sesión, por páginas. Van por fecha, del más reciente al más antiguo; los del mismo día, del último registrado al primero.

- Los filtros se pueden combinar: \`?bankId=banco-agricola&status=pending\`.
- Al pasar de página, repite los mismos filtros.`,
  })
  @ApiPage(BankCreditResponseDto, 'Una página de créditos')
  async list(
    @CurrentUser() user: User,
    @Query() query: ListBankCreditsQueryDto,
  ): Promise<Page<BankCreditResponseDto>> {
    const page = await this.credits.list(user.id, query);
    const day = today();
    return page.map((credit) => BankCreditResponseDto.from(credit, day));
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ver un crédito bancario',
    description:
      'Devuelve un crédito de quien inició sesión, con lo pagado, lo que falta, y cuánto y cuándo toca pagar. Si hay atraso, `nextPaymentAmount` ya incluye las cuotas vencidas y el interés moratorio hasta hoy.',
  })
  @ApiCreditId()
  @ApiOkResponse({ description: 'El crédito', type: BankCreditResponseDto })
  @ApiCreditNotFound()
  async get(
    @CurrentUser() user: User,
    @CreditId() id: string,
  ): Promise<BankCreditResponseDto> {
    return BankCreditResponseDto.from(
      await this.credits.get(user.id, id),
      today(),
    );
  }

  @Get(':id/amortization')
  @ApiOperation({
    summary: 'Ver la tabla de amortización',
    description: `Detalla cada cuota: cuánto va a capital, a interés y a seguro, y cuánto queda debiendo.

- Por defecto trae las cuotas que faltan, recalculadas con lo que ya se pagó, los pagos a capital y la mora hasta hoy. Con \`?view=original\` trae la tabla completa del contrato.
- El interés se cobra por día sobre el capital que falta, en años de 365 días, así que cambia un poco entre meses de 28 y 31 días.
- La última cuota se ajusta para dejar la deuda en cero. Si la cuota que enviaste no alcanza para el plazo, la última es más grande.
- Las cuotas llegan por páginas, en orden: son 480 como máximo. \`totalPayment\` y \`totalInterest\` suman la tabla completa, no solo la página.
- Al pasar de página, repite el mismo \`view\`. Si registras un pago mientras tanto, vuelve a pedir la primera: las cuotas que faltan se recalculan.`,
  })
  @ApiCreditId()
  @ApiPageWithTotals(
    AmortizationResponseDto,
    'Una página de las cuotas, con los totales de todas',
    {
      summary: 'Vista no válida',
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: [
        'view must be one of the following values: remaining, original',
      ],
    },
  )
  @ApiCreditNotFound()
  async getAmortization(
    @CurrentUser() user: User,
    @CreditId() id: string,
    @Query() query: AmortizationQueryDto,
  ): Promise<PageWithTotals<AmortizationResponseDto>> {
    const credit = await this.credits.get(user.id, id);
    return AmortizationResponseDto.from(credit, query, today());
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Corregir un crédito bancario',
    description: `Cambia solo los campos que envíes, y recalcula la deuda desde el inicio. Con \`installmentAmount: null\`, la cuota vuelve a ser la calculada.

Un crédito cancelado ya no se puede corregir si tiene algún pago registrado hace más de 3 meses.

Para registrar un pago no cambies el monto: usa \`POST /api/v1/bank-credits/{id}/payments\`.`,
  })
  @ApiCreditId()
  @ApiOkResponse({
    description: 'El crédito ya corregido',
    type: BankCreditResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    ...BROKEN_RULES,
    {
      summary: 'Hay pagos anteriores a la fecha nueva',
      ...PAYMENT_BEFORE_CREDIT,
    },
    {
      summary: 'La deuda quedaría en menos de lo ya pagado',
      message: 'Credit total is less than what was already paid',
      code: 'CREDIT_BELOW_PAID',
    },
  )
  @ApiRecordLock(LOCKED_CREDIT)
  @ApiCreditNotFound()
  async update(
    @CurrentUser() user: User,
    @CreditId() id: string,
    @Body() body: UpdateBankCreditDto,
  ): Promise<BankCreditResponseDto> {
    return BankCreditResponseDto.from(
      await this.credits.update(user.id, id, body),
      today(),
    );
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar un crédito bancario',
    description:
      'Lo borra para siempre, junto con sus pagos. Si ya se pagó no hace falta eliminarlo: queda como `paid`, y ya no se puede eliminar si tiene algún pago registrado hace más de 3 meses.',
  })
  @ApiCreditId()
  @ApiOkResponse({ description: 'Crédito eliminado; `data` es `null`' })
  @ApiRecordLock(LOCKED_CREDIT)
  @ApiCreditNotFound()
  async delete(
    @CurrentUser() user: User,
    @CreditId() id: string,
  ): Promise<void> {
    await this.credits.delete(user.id, id);
    await this.attachments.purge();
  }

  @Post(':id/payments')
  @ApiOperation({
    summary: 'Registrar un pago',
    description: `Registra lo que se pagó, y baja la deuda.

- El pago cubre, en este orden: el seguro, el interés moratorio, el interés y el capital.
- Un pago extra a capital va en \`principalAmount\`, junto con la cuota o solo. Se acepta el día del mes en que vence la cuota o en los \`principalPaymentDays\` del crédito. Con una cuota de $169.05, un pago de $219.05 con \`"principalAmount": "50.00"\`.
- Si pagas más que la cuota sin usar \`principalAmount\`, adelantas las siguientes.
- Un pago no puede ser mayor que lo que se debía ese día. Para cancelar todo, usa \`POST /api/v1/bank-credits/{id}/payoff\`.
- Si lo pagas desde una cuenta de ahorro, envía su \`id\` en \`savingsAccountId\`, o en \`bankAccountId\` si es corriente o simplificada: el monto se descuenta de ella con un retiro que se registra solo.
- Repetir la petición registra otro pago.`,
  })
  @ApiCreditId()
  @ApiCreatedResponse({
    description: 'Pago registrado',
    type: CreditPaymentResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    {
      summary: 'Pago mayor que lo que falta',
      ...PAYMENT_EXCEEDS_CREDIT,
    },
    { summary: 'Fecha anterior al crédito', ...PAYMENT_BEFORE_CREDIT },
    {
      summary: 'Capital, seguro y mora suman más que el pago',
      message: 'The parts of the payment are more than its amount',
      code: 'INVALID_PAYMENT_PARTS',
    },
    {
      summary: 'Pago a capital en un día que el banco no lo acepta',
      message: 'The bank does not take payments to the principal on that day',
      code: 'PRINCIPAL_PAYMENT_NOT_ALLOWED',
    },
    ...SAVINGS_PAYMENT_ERRORS,
  )
  @ApiCreditNotFound()
  async addPayment(
    @CurrentUser() user: User,
    @CreditId() id: string,
    @Body() body: CreateCreditPaymentDto,
  ): Promise<CreditPaymentResponseDto> {
    return CreditPaymentResponseDto.from(
      await this.credits.addPayment(user.id, id, body),
    );
  }

  @Post(':id/payoff')
  @ApiOperation({
    summary: 'Cancelar el crédito',
    description: `Registra un pago por todo lo que se debe en \`date\`, con el interés y la mora hasta ese día, y el crédito queda como \`paid\`. No hace falta enviar el monto: la respuesta lo trae. Se puede cualquier día.

Si te equivocas, elimina ese pago en \`DELETE /api/v1/bank-credits/{id}/payments/{paymentId}\`.`,
  })
  @ApiCreditId()
  @ApiCreatedResponse({
    description: 'El pago que canceló el crédito',
    type: CreditPaymentResponseDto,
  })
  @ApiInvalidBody(
    [DATE_DETAIL],
    {
      summary: 'Ya no se debía nada ese día',
      message: 'Nothing is owed on that date',
      code: 'CREDIT_ALREADY_PAID',
    },
    { summary: 'Fecha anterior al crédito', ...PAYMENT_BEFORE_CREDIT },
    {
      summary: 'Hay pagos posteriores a esa fecha',
      ...PAYMENT_EXCEEDS_CREDIT,
    },
    ...SAVINGS_PAYMENT_ERRORS,
  )
  @ApiCreditNotFound()
  async payOff(
    @CurrentUser() user: User,
    @CreditId() id: string,
    @Body() body: CreditPayoffDto,
  ): Promise<CreditPaymentResponseDto> {
    return CreditPaymentResponseDto.from(
      await this.credits.payOff(user.id, id, body),
    );
  }

  @Get(':id/payments')
  @ApiOperation({
    summary: 'Listar los pagos de un crédito',
    description:
      'Devuelve los pagos por páginas y por fecha, del más reciente al más antiguo; los del mismo día, del último registrado al primero.',
  })
  @ApiCreditId()
  @ApiPage(CreditPaymentResponseDto, 'Una página de pagos')
  @ApiCreditNotFound()
  async listPayments(
    @CurrentUser() user: User,
    @CreditId() id: string,
    @Query() query: PageQueryDto,
  ): Promise<Page<CreditPaymentResponseDto>> {
    const page = await this.credits.listPayments(user.id, id, query);
    const attachments = await this.attachments.ofOwners(
      'bankCreditPaymentId',
      page.items.map((payment) => payment.id),
    );
    return page.map((payment) =>
      CreditPaymentResponseDto.from(payment, attachments.get(payment.id)),
    );
  }

  @Delete(':id/payments/:paymentId')
  @ApiOperation({
    summary: 'Eliminar un pago',
    description:
      'Lo borra para siempre y recalcula la deuda. Para corregir un pago, elimínalo y regístralo de nuevo. Si el crédito está cancelado, solo se puede durante los 3 meses siguientes a registrar el pago.',
  })
  @ApiCreditId()
  @ApiParam({
    name: 'paymentId',
    description: 'El `id` del pago',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({ description: 'Pago eliminado; `data` es `null`' })
  @ApiRecordLock(
    'El crédito está cancelado y el pago se registró hace más de 3 meses',
  )
  @ApiError(
    HttpStatus.NOT_FOUND,
    'No existe el crédito o no tiene ese pago, o es de otro usuario',
    [
      CREDIT_NOT_FOUND,
      { summary: 'Pago no encontrado', message: 'Payment not found' },
    ],
  )
  async deletePayment(
    @CurrentUser() user: User,
    @CreditId() id: string,
    @PaymentId() paymentId: string,
  ): Promise<void> {
    await this.credits.deletePayment(user.id, id, paymentId);
    await this.attachments.purge();
  }
}
