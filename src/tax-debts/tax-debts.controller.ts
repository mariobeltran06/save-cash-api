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
import { paymentNotFound } from '../bank-credits/credits.service.js';
import {
  AmortizationQueryDto,
  AmortizationResponseDto,
} from '../bank-credits/dto/amortization.dto.js';
import { CreateTaxDebtDto } from './dto/create-tax-debt.dto.js';
import { ListTaxDebtsQueryDto } from './dto/list-tax-debts-query.dto.js';
import {
  CreateTaxDebtPaymentDto,
  TaxDebtPaymentResponseDto,
  TaxDebtPayoffDto,
} from './dto/tax-debt-payment.dto.js';
import { TaxDebtResponseDto } from './dto/tax-debt-response.dto.js';
import { CreateTaxRatesDto } from './dto/tax-rates.dto.js';
import { UpdateTaxDebtDto } from './dto/update-tax-debt.dto.js';
import { taxDebtNotFound, TaxDebtsService } from './tax-debts.service.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const DebtId = (): ParameterDecorator =>
  Param('id', new ParseUUIDPipe({ exceptionFactory: taxDebtNotFound }));

function PaymentId(): ParameterDecorator {
  const pipe = new ParseUUIDPipe({ exceptionFactory: paymentNotFound });
  return Param('paymentId', pipe);
}

const ApiDebtId = (): MethodDecorator =>
  ApiParam({
    name: 'id',
    description: 'El `id` de la deuda',
    schema: { type: 'string', format: 'uuid' },
  });

const DEBT_NOT_FOUND = {
  summary: 'Deuda no encontrada',
  message: 'Tax debt not found',
};

const ApiDebtNotFound = (): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe una deuda con ese `id`, o es de otro usuario',
    [DEBT_NOT_FOUND],
  );

const AMOUNT_DETAIL =
  'amount must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"';
const DATE_DETAIL = 'date must be a valid date (YYYY-MM-DD)';
const INTEREST_WITH_AMNESTY = {
  summary: 'Con amnistía fiscal y con tasa de interés',
  message: 'A debt with a tax amnesty has no interest',
  code: 'INTEREST_WITH_AMNESTY',
};
const DEBT_BELOW_PAID = {
  summary: 'La deuda quedaría en menos de lo ya pagado',
  message: 'Credit total is less than what was already paid',
  code: 'CREDIT_BELOW_PAID',
};
const BROKEN_RULES = [
  {
    summary: 'Sin amnistía fiscal y sin las dos tasas de interés',
    message: 'Both interest rates are required without a tax amnesty',
    code: 'INTEREST_RATE_REQUIRED',
  },
  INTEREST_WITH_AMNESTY,
  {
    summary: 'La primera cuota es anterior a la deuda',
    message: 'First payment date is before the credit date',
    code: 'INVALID_PAYMENT_DATE',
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
const LOCKED_DEBT =
  'La deuda está pagada y tiene pagos registrados hace más de 3 meses';

@ApiTags('tax-debts')
@ApiSession()
@ApiRateLimited()
@Controller('tax-debts')
export class TaxDebtsController {
  constructor(
    private readonly debts: TaxDebtsService,
    private readonly attachments: AttachmentsService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Registrar una deuda con Hacienda',
    description: `Guarda lo que debes al Ministerio de Hacienda.

- Envía el monto, el día en que venció el impuesto y el día en que vence el primer pago.
- Se paga de un solo si no envías \`installments\`, o en las cuotas mensuales que indiques ahí.
- Sin amnistía fiscal son obligatorias las dos tasas: \`interestRate\`, para los primeros 60 días de atraso, y \`overdueInterestRate\`, que se aplica sola desde el día 61. Si son otros días, envíalos en \`overdueAfterDays\`. Envía las que regían en \`date\`; las que Hacienda haya publicado después van en \`POST /api/v1/tax-debts/{id}/rates\`. Con \`hasTaxAmnesty: true\` se paga solo el monto, sin intereses.
- Si no envías \`installmentAmount\`, la API calcula una cuota fija.
- Si diste una prima, regístrala como un gasto y envía en \`amount\` y en \`installments\` solo lo que quedó.
- Registrarla no cambia el balance, porque no recibiste dinero. Solo restan sus pagos.
- Repetir la petición crea otra deuda.`,
  })
  @ApiCreatedResponse({
    description: 'Deuda registrada',
    type: TaxDebtResponseDto,
  })
  @ApiInvalidBody([AMOUNT_DETAIL, DATE_DETAIL], ...BROKEN_RULES)
  async create(
    @CurrentUser() user: User,
    @Body() body: CreateTaxDebtDto,
  ): Promise<TaxDebtResponseDto> {
    return TaxDebtResponseDto.from(
      await this.debts.create(user.id, body),
      today(),
    );
  }

  @Get()
  @ApiOperation({
    summary: 'Listar mis deudas con Hacienda',
    description: `Devuelve las deudas de quien inició sesión, por páginas. Van por fecha, de la más reciente a la más antigua; las del mismo día, de la última registrada a la primera.

- Con \`?status=pending\` llegan solo las que aún se deben, y con \`?status=paid\` las ya pagadas.
- Al pasar de página, repite el mismo filtro.`,
  })
  @ApiPage(TaxDebtResponseDto, 'Una página de deudas')
  async list(
    @CurrentUser() user: User,
    @Query() query: ListTaxDebtsQueryDto,
  ): Promise<Page<TaxDebtResponseDto>> {
    const page = await this.debts.list(user.id, query);
    const day = today();
    return page.map((debt) => TaxDebtResponseDto.from(debt, day));
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ver una deuda con Hacienda',
    description:
      'Devuelve una deuda de quien inició sesión, con lo pagado, lo que falta con el interés hasta hoy, y cuánto y cuándo toca pagar. Si hay atraso, `nextPaymentAmount` ya incluye las cuotas vencidas.',
  })
  @ApiDebtId()
  @ApiOkResponse({
    description: 'La deuda',
    type: TaxDebtResponseDto,
  })
  @ApiDebtNotFound()
  async get(
    @CurrentUser() user: User,
    @DebtId() id: string,
  ): Promise<TaxDebtResponseDto> {
    return TaxDebtResponseDto.from(await this.debts.get(user.id, id), today());
  }

  @Get(':id/amortization')
  @ApiOperation({
    summary: 'Ver las cuotas',
    description: `Detalla cada cuota: cuánto baja la deuda, cuánto es interés y cuánto queda debiendo. Si se paga de un solo, es una.

- Por defecto trae las cuotas que faltan, recalculadas con lo que ya se pagó. Con \`?view=original\` trae todas, como si no hubiera pagos.
- El interés se cobra por día sobre lo que falta, en años de 365 días. Con amnistía fiscal es cero.
- La última cuota se ajusta para dejar la deuda en cero.
- \`insurance\` y \`lateInterest\` son siempre \`"0.00"\`: solo los cobran los bancos.
- Las cuotas llegan por páginas, en orden: son 120 como máximo. \`totalPayment\` y \`totalInterest\` suman la tabla completa, no solo la página.
- Al pasar de página, repite el mismo \`view\`. Si registras un pago mientras tanto, vuelve a pedir la primera: las cuotas que faltan se recalculan.`,
  })
  @ApiDebtId()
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
  @ApiDebtNotFound()
  async getAmortization(
    @CurrentUser() user: User,
    @DebtId() id: string,
    @Query() query: AmortizationQueryDto,
  ): Promise<PageWithTotals<AmortizationResponseDto>> {
    const debt = await this.debts.get(user.id, id);
    return AmortizationResponseDto.from(debt, query, today());
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Corregir una deuda con Hacienda',
    description: `Cambia solo los campos que envíes, y recalcula la deuda desde el inicio. Con \`installmentAmount: null\`, la cuota vuelve a ser la calculada.

- Si entró en una amnistía fiscal, envía \`hasTaxAmnesty: true\`: se quita todo el interés, y lo que ya habías pagado de él baja la deuda. Si Hacienda no te lo reconoció, corrige también \`amount\`.
- Si perdió la amnistía, envía \`hasTaxAmnesty: false\` con las dos tasas.
- Si cambias \`overdueAfterDays\`, el interés se vuelve a calcular desde el inicio con esos días.
- Si Hacienda cambió las tasas no las corrijas aquí, porque cambiaría el interés de los días anteriores: usa \`POST /api/v1/tax-debts/{id}/rates\`.
- Una deuda ya pagada no se puede corregir si tiene algún pago registrado hace más de 3 meses.

Para registrar un pago no cambies el monto: usa \`POST /api/v1/tax-debts/{id}/payments\`.`,
  })
  @ApiDebtId()
  @ApiOkResponse({
    description: 'La deuda ya corregida',
    type: TaxDebtResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    ...BROKEN_RULES,
    {
      summary: 'Hay pagos anteriores a la fecha nueva',
      ...PAYMENT_BEFORE_CREDIT,
    },
    DEBT_BELOW_PAID,
  )
  @ApiRecordLock(LOCKED_DEBT)
  @ApiDebtNotFound()
  async update(
    @CurrentUser() user: User,
    @DebtId() id: string,
    @Body() body: UpdateTaxDebtDto,
  ): Promise<TaxDebtResponseDto> {
    return TaxDebtResponseDto.from(
      await this.debts.update(user.id, id, body),
      today(),
    );
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar una deuda con Hacienda',
    description:
      'La borra para siempre, junto con sus pagos, que dejan de restar del balance. Si ya se pagó no hace falta eliminarla: queda como `paid`, y ya no se puede eliminar si tiene algún pago registrado hace más de 3 meses.',
  })
  @ApiDebtId()
  @ApiOkResponse({
    description: 'Deuda eliminada; `data` es `null`',
  })
  @ApiRecordLock(LOCKED_DEBT)
  @ApiDebtNotFound()
  async delete(@CurrentUser() user: User, @DebtId() id: string): Promise<void> {
    await this.debts.delete(user.id, id);
    await this.attachments.purge();
  }

  @Post(':id/rates')
  @ApiOperation({
    summary: 'Registrar tasas nuevas',
    description: `Guarda las dos tasas que rigen desde un día, cuando Hacienda las cambia. El interés de los días anteriores queda como estaba.

- Hacienda publica tasas nuevas cada seis meses. Si la deuda es de hace tiempo, registra una vez cada cambio.
- Si ya había tasas desde ese mismo día, las reemplaza.
- La cuota no cambia, para que las ya pagadas sigan completas: la diferencia va en la última.`,
  })
  @ApiDebtId()
  @ApiCreatedResponse({
    description: 'La deuda, con las tasas nuevas',
    type: TaxDebtResponseDto,
  })
  @ApiInvalidBody(
    [
      'from must be a valid date (YYYY-MM-DD)',
      'overdueInterestRate must be a string with a percentage from 0 to 100 with up to 2 decimals, such as "10.50"',
    ],
    {
      summary: 'Las tasas no empiezan después de la deuda',
      message: 'New rates must start after the date of the debt',
      code: 'INVALID_RATE_DATE',
    },
    INTEREST_WITH_AMNESTY,
    DEBT_BELOW_PAID,
  )
  @ApiRecordLock(LOCKED_DEBT)
  @ApiDebtNotFound()
  async setRates(
    @CurrentUser() user: User,
    @DebtId() id: string,
    @Body() body: CreateTaxRatesDto,
  ): Promise<TaxDebtResponseDto> {
    return TaxDebtResponseDto.from(
      await this.debts.setRates(user.id, id, body),
      today(),
    );
  }

  @Delete(':id/rates/:from')
  @ApiOperation({
    summary: 'Eliminar tasas registradas',
    description:
      'Quita las tasas que empezaban ese día y recalcula la deuda: siguen rigiendo las anteriores. Las del inicio no se eliminan, se corrigen en `PATCH /api/v1/tax-debts/{id}`.',
  })
  @ApiDebtId()
  @ApiParam({
    name: 'from',
    description: 'El `from` de las tasas (`YYYY-MM-DD`)',
    schema: { type: 'string', format: 'date' },
  })
  @ApiOkResponse({
    description: 'La deuda, sin esas tasas',
    type: TaxDebtResponseDto,
  })
  @ApiError(HttpStatus.BAD_REQUEST, 'No se pueden quitar esas tasas', [
    DEBT_BELOW_PAID,
  ])
  @ApiRecordLock(LOCKED_DEBT)
  @ApiError(
    HttpStatus.NOT_FOUND,
    'No existe la deuda o no tiene tasas desde ese día, o es de otro usuario',
    [
      DEBT_NOT_FOUND,
      { summary: 'Tasas no encontradas', message: 'Rates not found' },
    ],
  )
  async deleteRates(
    @CurrentUser() user: User,
    @DebtId() id: string,
    @Param('from') from: string,
  ): Promise<TaxDebtResponseDto> {
    return TaxDebtResponseDto.from(
      await this.debts.deleteRates(user.id, id, from),
      today(),
    );
  }

  @Post(':id/payments')
  @ApiOperation({
    summary: 'Registrar un pago',
    description: `Registra lo que se pagó, y baja la deuda.

- El pago cubre primero el interés y luego la deuda. Puede ser menor o mayor que la cuota: si pagas de más, adelantas las siguientes.
- Un pago no puede ser mayor que lo que se debía ese día. Para pagar de un solo todo lo que falta, usa \`POST /api/v1/tax-debts/{id}/payoff\`.
- Resta del balance en el mes de \`date\`, dentro de \`loansOut\`. No lo registres también como un gasto.
- Si lo pagas desde una cuenta de ahorro, envía su \`id\` en \`savingsAccountId\`, o en \`bankAccountId\` si es corriente o simplificada: el monto se descuenta de ella con un retiro que se registra solo.
- Repetir la petición registra otro pago.`,
  })
  @ApiDebtId()
  @ApiCreatedResponse({
    description: 'Pago registrado',
    type: TaxDebtPaymentResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    {
      summary: 'Pago mayor que lo que falta',
      ...PAYMENT_EXCEEDS_CREDIT,
    },
    {
      summary: 'Fecha anterior a la deuda',
      ...PAYMENT_BEFORE_CREDIT,
    },
    ...SAVINGS_PAYMENT_ERRORS,
  )
  @ApiDebtNotFound()
  async addPayment(
    @CurrentUser() user: User,
    @DebtId() id: string,
    @Body() body: CreateTaxDebtPaymentDto,
  ): Promise<TaxDebtPaymentResponseDto> {
    return TaxDebtPaymentResponseDto.from(
      await this.debts.addPayment(user.id, id, body),
    );
  }

  @Post(':id/payoff')
  @ApiOperation({
    summary: 'Pagar de un solo todo lo que falta',
    description: `Registra un pago por todo lo que se debe en \`date\`, con el interés hasta ese día, y la deuda queda como \`paid\`. Sirve también si la pagabas en cuotas. No hace falta enviar el monto: la respuesta lo trae.

Si te equivocas, elimina ese pago en \`DELETE /api/v1/tax-debts/{id}/payments/{paymentId}\`.`,
  })
  @ApiDebtId()
  @ApiCreatedResponse({
    description: 'El pago que canceló la deuda',
    type: TaxDebtPaymentResponseDto,
  })
  @ApiInvalidBody(
    [DATE_DETAIL],
    {
      summary: 'Ya no se debía nada ese día',
      message: 'Nothing is owed on that date',
      code: 'CREDIT_ALREADY_PAID',
    },
    {
      summary: 'Fecha anterior a la deuda',
      ...PAYMENT_BEFORE_CREDIT,
    },
    {
      summary: 'Hay pagos posteriores a esa fecha',
      ...PAYMENT_EXCEEDS_CREDIT,
    },
    ...SAVINGS_PAYMENT_ERRORS,
  )
  @ApiDebtNotFound()
  async payOff(
    @CurrentUser() user: User,
    @DebtId() id: string,
    @Body() body: TaxDebtPayoffDto,
  ): Promise<TaxDebtPaymentResponseDto> {
    return TaxDebtPaymentResponseDto.from(
      await this.debts.payOff(user.id, id, body),
    );
  }

  @Get(':id/payments')
  @ApiOperation({
    summary: 'Listar los pagos de una deuda',
    description:
      'Devuelve los pagos por páginas y por fecha, del más reciente al más antiguo; los del mismo día, del último registrado al primero.',
  })
  @ApiDebtId()
  @ApiPage(TaxDebtPaymentResponseDto, 'Una página de pagos')
  @ApiDebtNotFound()
  async listPayments(
    @CurrentUser() user: User,
    @DebtId() id: string,
    @Query() query: PageQueryDto,
  ): Promise<Page<TaxDebtPaymentResponseDto>> {
    const page = await this.debts.listPayments(user.id, id, query);
    const attachments = await this.attachments.ofOwners(
      'bankCreditPaymentId',
      page.items.map((payment) => payment.id),
    );
    return page.map((payment) =>
      TaxDebtPaymentResponseDto.from(payment, attachments.get(payment.id)),
    );
  }

  @Delete(':id/payments/:paymentId')
  @ApiOperation({
    summary: 'Eliminar un pago',
    description:
      'Lo borra para siempre y recalcula la deuda. Para corregir un pago, elimínalo y regístralo de nuevo. Si la deuda está pagada, solo se puede durante los 3 meses siguientes a registrar el pago.',
  })
  @ApiDebtId()
  @ApiParam({
    name: 'paymentId',
    description: 'El `id` del pago',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({ description: 'Pago eliminado; `data` es `null`' })
  @ApiRecordLock(
    'La deuda está pagada y el pago se registró hace más de 3 meses',
  )
  @ApiError(
    HttpStatus.NOT_FOUND,
    'No existe la deuda o no tiene ese pago, o es de otro usuario',
    [
      DEBT_NOT_FOUND,
      { summary: 'Pago no encontrado', message: 'Payment not found' },
    ],
  )
  async deletePayment(
    @CurrentUser() user: User,
    @DebtId() id: string,
    @PaymentId() paymentId: string,
  ): Promise<void> {
    await this.debts.deletePayment(user.id, id, paymentId);
    await this.attachments.purge();
  }
}
