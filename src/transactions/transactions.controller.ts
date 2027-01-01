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
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { StorageDisk, type StoredUpload } from '@nestjs/storage';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  ApiAttachmentFile,
  ATTACHMENT_NOT_FOUND,
  AttachmentFile,
  ReceivesAttachment,
  serveAttachment,
} from '../attachments/attachments.http.js';
import { AttachmentResponseDto } from '../attachments/dto/attachment-response.dto.js';
import {
  ApiError,
  ApiInvalidBody,
  ApiRateLimited,
  ApiSession,
  ErrorExample,
} from '../common/openapi/api-error.decorator.js';
import {
  ApiPage,
  ApiPageWithTotals,
} from '../common/pagination/api-page.decorator.js';
import { ApiRecordLock } from '../common/record-lock.js';
import { Page, PageWithTotals } from '../common/pagination/page.js';
import {
  CLOSED_ACCOUNT_WITH_MONEY,
  INSUFFICIENT_FUNDS,
  INVALID_BANK_ACCOUNT_PAYMENT,
  INVALID_SAVINGS_PAYMENT,
  SAVINGS_PAYMENT_ERRORS,
} from '../savings/savings-errors.js';
import { COUNTRY_NOT_FOUND } from '../countries/country-code.js';
import { User } from '../users/user.entity.js';
import { CreateTransactionDto } from './dto/create-transaction.dto.js';
import { ListTransactionsQueryDto } from './dto/list-transactions-query.dto.js';
import { SummaryQueryDto } from './dto/summary-query.dto.js';
import { SummaryResponseDto } from './dto/summary-response.dto.js';
import { TransactionResponseDto } from './dto/transaction-response.dto.js';
import { INVALID_REMITTANCE } from './remittance.js';
import { UpdateTransactionDto } from './dto/update-transaction.dto.js';
import {
  transactionNotFound,
  TransactionsService,
} from './transactions.service.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const TransactionId = (): ParameterDecorator =>
  Param('id', new ParseUUIDPipe({ exceptionFactory: transactionNotFound }));

const ApiTransactionId = (): MethodDecorator =>
  ApiParam({
    name: 'id',
    description: 'El `id` del movimiento',
    schema: { type: 'string', format: 'uuid' },
  });

const ApiTransactionNotFound = (
  ...otherExamples: ErrorExample[]
): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe un movimiento con ese `id`, o es de otro usuario',
    [
      {
        summary: 'Movimiento no encontrado',
        message: 'Transaction not found',
      },
      ...otherExamples,
    ],
  );

const AMOUNT_DETAIL =
  'amount must be a string with a positive number of up to 10 digits and 2 decimals, such as "25.50"';
const INVALID_CATEGORY = {
  summary: 'Categoría que no existe o es de otro tipo',
  message: 'Category not found for this type',
  code: 'INVALID_CATEGORY',
};
const CARD_NOT_FOUND = {
  summary: 'La tarjeta de crédito no existe o es de otro usuario',
  message: 'Credit card not found',
  code: 'CREDIT_CARD_NOT_FOUND',
};
const INVALID_PAYMENT_METHOD = {
  summary: 'Falta `creditCardId`, o es efectivo y lo lleva',
  message: 'Payment method and credit card do not match',
  code: 'INVALID_PAYMENT_METHOD',
};
const INVALID_POINTS = {
  summary: 'Puntos o millas sin `points`, o `points` con otra forma de pago',
  message: 'Points are required with points or miles, and only with them',
  code: 'INVALID_POINTS',
};
const AMOUNT_REQUIRED = {
  summary: 'Pasa de puntos o millas a dinero sin `amount`',
  message: 'Amount is required',
  code: 'AMOUNT_REQUIRED',
};
const PAWN_INCOME = {
  summary: 'Es el ingreso de un empeño no recuperado',
  message: 'This income changes only with its pawn',
  code: 'PAWN_INCOME',
};
const REWARDS_EXCEEDED = {
  summary: 'Se gasta más cashback, puntos o millas de lo recibido',
  message: 'More rewards were spent than received',
  code: 'REWARDS_EXCEEDED',
};
const DATE_DETAIL = 'date must be a valid date (YYYY-MM-DD)';

@ApiTags('transactions')
@ApiSession()
@ApiRateLimited()
@Controller('transactions')
export class TransactionsController {
  constructor(
    private readonly transactions: TransactionsService,
    private readonly disk: StorageDisk,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Registrar un gasto o un ingreso',
    description: `Guarda un movimiento a nombre de quien inició sesión.

- El monto va como texto (\`"25.50"\`) y siempre positivo: \`type\` dice si es gasto o ingreso.
- La categoría es opcional y debe ser del mismo tipo: las tuyas están en \`GET /api/v1/categories\`.
- En \`paymentMethod\` va cómo se pagó un gasto: efectivo (\`cash\`), tarjeta de crédito (\`credit_card\`), \`cashback\`, puntos (\`points\`) o millas (\`miles\`). Menos en efectivo, envía también el \`id\` de la tarjeta en \`creditCardId\`.
- Con \`credit_card\`, el gasto cuenta ese día y sube lo que debes en la tarjeta. Los intereses y comisiones que cobre el banco se registran igual.
- Las recompensas que recibes se registran como un ingreso con \`cashback\`, \`points\` o \`miles\`, y un gasto pagado con ellas las descuenta. Con puntos o millas es obligatorio indicar cuántos en \`points\`, y \`amount\` es opcional. El cashback cuenta en el balance; los puntos y las millas no, porque no son dólares.
- La fecha es un día del calendario, sin hora: envía el día que ve el usuario en su dispositivo.
- Si pagas un gasto desde una cuenta de ahorro, envía su \`id\` en \`savingsAccountId\`, o en \`bankAccountId\` si es corriente o simplificada: el monto se descuenta de ella con un retiro que se registra solo.
- Si un ingreso llegó a una cuenta corriente o simplificada, como el sueldo, envía su \`id\` en \`bankAccountId\`: el depósito en la cuenta se registra solo.
- Si un ingreso es una remesa, puedes indicar quién la envió (\`remittanceSender\`), desde qué país (\`remittanceCountry\`) y por qué medio (\`remittanceChannel\`). Los tres son opcionales y no van en un gasto.
- Repetir la petición crea otro movimiento.`,
  })
  @ApiCreatedResponse({
    description: 'Movimiento registrado',
    type: TransactionResponseDto,
  })
  @ApiInvalidBody(
    [
      'type must be one of the following values: expense, income',
      AMOUNT_DETAIL,
      DATE_DETAIL,
    ],
    INVALID_CATEGORY,
    INVALID_REMITTANCE,
    COUNTRY_NOT_FOUND,
    CARD_NOT_FOUND,
    INVALID_PAYMENT_METHOD,
    INVALID_POINTS,
    REWARDS_EXCEEDED,
    INVALID_SAVINGS_PAYMENT,
    INVALID_BANK_ACCOUNT_PAYMENT,
    ...SAVINGS_PAYMENT_ERRORS,
  )
  async create(
    @CurrentUser() user: User,
    @Body() body: CreateTransactionDto,
  ): Promise<TransactionResponseDto> {
    return TransactionResponseDto.from(
      await this.transactions.create(user.id, body),
    );
  }

  @Get()
  @ApiOperation({
    summary: 'Listar mis gastos e ingresos',
    description: `Devuelve los movimientos de quien inició sesión, por páginas. Van por fecha, de la más reciente a la más antigua; los del mismo día, del último registrado al primero.

- Los filtros se pueden combinar. Por ejemplo, los gastos de enero: \`?type=expense&from=2026-01-01&to=2026-01-31\`.
- Al pasar de página, repite los mismos filtros.`,
  })
  @ApiPage(TransactionResponseDto, 'Una página de movimientos')
  async list(
    @CurrentUser() user: User,
    @Query() query: ListTransactionsQueryDto,
  ): Promise<Page<TransactionResponseDto>> {
    const page = await this.transactions.list(user.id, query);
    return page.map((transaction) => TransactionResponseDto.from(transaction));
  }

  // Before `:id`, which would take "summary" as an id.
  @Get('summary')
  @ApiOperation({
    summary: 'Ver el balance del mes y el gasto por categoría',
    description: `Suma los movimientos de un mes de quien inició sesión: ingresos, gastos, balance y cuánto se gastó en cada categoría.

- El balance arrastra lo que sobró o faltó en todos los meses anteriores, que llega aparte en \`previousBalance\`.
- Corregir un movimiento de un mes pasado cambia también el balance de los siguientes.
- Los préstamos y los créditos bancarios también cuentan, aparte de los ingresos y gastos: \`loansIn\` suma y \`loansOut\` resta. No entran los que tienen \`affectsBalance: false\`, y uno cancelado (\`paid\`) deja de contar por completo, también en los meses pasados.
- Una deuda con Hacienda no suma nada, porque no recibiste dinero. Sus pagos restan en \`loansOut\`, también cuando ya está pagada.
- Una compra con tarjeta de crédito es un gasto del día en que se hizo. Pagar la tarjeta no lo resta otra vez: en \`loansOut\` solo cuenta la parte del pago que no cubre gastos registrados con ella, como una deuda anterior.
- Un empeño suma en \`loansIn\` mientras sigue activo y sus pagos restan en \`loansOut\`. Si recuperas el artículo deja de contar; si no, su monto pasa a ser un ingreso del mes en que lo decidiste.
- Apartar dinero en una cuenta de ahorro no es un gasto, ni sacarlo un ingreso: van en \`savingsDeposits\`, que resta, y \`savingsWithdrawals\`, que suma. Así \`balance\` es lo disponible fuera de los ahorros; lo ahorrado está en \`GET /api/v1/savings-accounts/summary\`.
- Un depósito a plazo cuenta igual: resta en \`savingsDeposits\` al abrirlo y suma en \`savingsWithdrawals\`, con sus intereses, al retirarlo. Lo que tienes en ellos está en \`GET /api/v1/term-deposits/summary\`.
- Una inversión también: lo que pones resta en \`savingsDeposits\` y lo que retiras suma en \`savingsWithdrawals\`, con su ganancia.
- Lo pagado desde una cuenta de ahorro resta como cualquier gasto o pago, y suma igual en \`savingsWithdrawals\`: no cambia lo disponible, porque ya se había restado al apartarlo.
- Lo que tienes en cuentas corrientes y simplificadas es dinero disponible: está dentro de \`balance\`. Solo suman lo que ya tenías al registrarlas (\`initialBalances\`) y tus ingresos. Sus depósitos y retiros no cambian nada, porque el dinero solo pasa de tu mano al banco o al revés. Lo que hay en ellas está en \`GET /api/v1/bank-accounts/summary\`.
- El cashback cuenta como un ingreso al recibirlo y como un gasto al usarlo. Los puntos y las millas no entran en ningún total.
- Los gastos sin categoría van juntos en un elemento con \`category: null\`.
- Un mes sin movimientos conserva el balance anterior y no trae categorías.
- Las categorías llegan por páginas, de la de mayor gasto a la de menor. Los totales son siempre los del mes completo. Al pasar de página, repite el mismo \`month\`.
- Para ver los movimientos de una categoría, usa \`GET /api/v1/transactions\` con \`categoryId\`, \`from\` y \`to\`.`,
  })
  @ApiPageWithTotals(
    SummaryResponseDto,
    'Los totales del mes y una página de categorías',
    {
      summary: 'Mes no válido',
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: ['month must be a valid month (YYYY-MM)'],
    },
  )
  summarize(
    @CurrentUser() user: User,
    @Query() query: SummaryQueryDto,
  ): Promise<PageWithTotals<SummaryResponseDto>> {
    return this.transactions.summarize(user.id, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Ver un gasto o un ingreso',
    description: 'Devuelve un movimiento de quien inició sesión.',
  })
  @ApiTransactionId()
  @ApiOkResponse({
    description: 'El movimiento',
    type: TransactionResponseDto,
  })
  @ApiTransactionNotFound()
  async get(
    @CurrentUser() user: User,
    @TransactionId() id: string,
  ): Promise<TransactionResponseDto> {
    return TransactionResponseDto.from(
      await this.transactions.get(user.id, id),
    );
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Corregir un gasto o un ingreso',
    description: `Cambia solo los campos que envíes. Para quitar la descripción o la categoría, envíalas como \`null\`.

Si cambias \`type\` sin enviar \`categoryId\`, el movimiento queda sin categoría, porque cada una es de un solo tipo. Si pasa a ser un gasto, también pierde los datos de la remesa.

Si el gasto se pagó desde una cuenta de ahorro, el retiro cambia con él. Con \`"savingsAccountId": null\` se quita, y también si pasa a ser un ingreso o a pagarse con tarjeta.

Igual con una cuenta corriente o simplificada y \`bankAccountId\`, pero si un gasto pasa a ser un ingreso, el retiro pasa a ser un depósito en la misma cuenta. Un ingreso que ya se gastó desde la cuenta no se puede bajar ni quitar de ella.

Un movimiento de un gasto o ingreso fijo se corrige igual, sin cambiar los siguientes. Si trae \`accountIssue\`, indica aquí de dónde salió el dinero.

Solo se puede corregir durante los 3 meses siguientes a registrarlo, sin importar su \`date\`.

Del ingreso de un empeño no recuperado (\`pawnId\`) solo se pueden cambiar la categoría y la descripción.`,
  })
  @ApiTransactionId()
  @ApiOkResponse({
    description: 'El movimiento ya corregido',
    type: TransactionResponseDto,
  })
  @ApiInvalidBody(
    [AMOUNT_DETAIL, DATE_DETAIL],
    INVALID_CATEGORY,
    INVALID_REMITTANCE,
    COUNTRY_NOT_FOUND,
    CARD_NOT_FOUND,
    INVALID_PAYMENT_METHOD,
    INVALID_POINTS,
    AMOUNT_REQUIRED,
    REWARDS_EXCEEDED,
    INVALID_SAVINGS_PAYMENT,
    INVALID_BANK_ACCOUNT_PAYMENT,
    ...SAVINGS_PAYMENT_ERRORS,
  )
  @ApiRecordLock(
    'Se registró hace más de 3 meses, es el ingreso de un empeño, o dejaría dinero en una cuenta cerrada',
    PAWN_INCOME,
    CLOSED_ACCOUNT_WITH_MONEY,
  )
  @ApiTransactionNotFound()
  async update(
    @CurrentUser() user: User,
    @TransactionId() id: string,
    @Body() body: UpdateTransactionDto,
  ): Promise<TransactionResponseDto> {
    return TransactionResponseDto.from(
      await this.transactions.update(user.id, id, body),
    );
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Eliminar un gasto o un ingreso',
    description:
      'Lo borra para siempre, con su comprobante: no se puede recuperar. Solo se puede durante los 3 meses siguientes a registrarlo, sin importar su `date`. El ingreso de un empeño no recuperado no se elimina aquí: reabre el empeño en `POST /api/v1/pawns/{id}/reopen`.',
  })
  @ApiTransactionId()
  @ApiOkResponse({ description: 'Movimiento eliminado; `data` es `null`' })
  @ApiError(
    HttpStatus.BAD_REQUEST,
    'Ya se gastó ese ingreso: el cashback, los puntos, las millas o el dinero de la cuenta a la que llegó',
    [REWARDS_EXCEEDED, INSUFFICIENT_FUNDS],
  )
  @ApiRecordLock(
    'Se registró hace más de 3 meses, o es el ingreso de un empeño',
    PAWN_INCOME,
  )
  @ApiTransactionNotFound()
  async delete(
    @CurrentUser() user: User,
    @TransactionId() id: string,
  ): Promise<void> {
    await this.transactions.delete(user.id, id);
  }

  @Put(':id/attachment')
  @ApiOperation({
    summary: 'Adjuntar el comprobante de un gasto o un ingreso',
    description: `Guarda un archivo PDF, JPEG, JPG o PNG de 5 MB como máximo, enviado como \`multipart/form-data\` en el campo \`file\`.

- Es opcional. Primero se registra el movimiento y después se adjunta su archivo.
- Hay un solo comprobante por movimiento: si ya tenía uno, el nuevo lo reemplaza.
- Pasados 3 meses desde que se registró el movimiento, se puede agregar un comprobante si no tiene, pero no reemplazarlo.
- El tipo se comprueba con el contenido del archivo, no con su nombre.`,
  })
  @ApiTransactionId()
  @ReceivesAttachment()
  @ApiOkResponse({
    description: 'Comprobante guardado',
    type: AttachmentResponseDto,
  })
  @ApiRecordLock('Se registró hace más de 3 meses y ya tiene comprobante')
  @ApiTransactionNotFound()
  async attach(
    @CurrentUser() user: User,
    @TransactionId() id: string,
    @AttachmentFile() file: StoredUpload,
  ): Promise<AttachmentResponseDto> {
    return AttachmentResponseDto.from(
      await this.transactions.attach(user.id, id, file),
    );
  }

  @Get(':id/attachment')
  @ApiOperation({
    summary: 'Descargar el comprobante de un gasto o un ingreso',
    description:
      'Devuelve el archivo. Pide `accessToken` como las demás rutas, así que no se puede abrir con un enlace directo.',
  })
  @ApiTransactionId()
  @ApiAttachmentFile()
  @ApiTransactionNotFound(ATTACHMENT_NOT_FOUND)
  async download(
    @CurrentUser() user: User,
    @TransactionId() id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile | undefined> {
    const attachment = await this.transactions.getAttachment(user.id, id);
    return serveAttachment(this.disk, attachment, req, res);
  }

  @Delete(':id/attachment')
  @ApiOperation({
    summary: 'Quitar el comprobante de un gasto o un ingreso',
    description:
      'Borra el archivo para siempre. El movimiento queda como estaba. Solo se puede durante los 3 meses siguientes a registrar el movimiento.',
  })
  @ApiTransactionId()
  @ApiOkResponse({ description: 'Comprobante eliminado; `data` es `null`' })
  @ApiRecordLock('Se registró hace más de 3 meses y ya tiene comprobante')
  @ApiTransactionNotFound(ATTACHMENT_NOT_FOUND)
  async detach(
    @CurrentUser() user: User,
    @TransactionId() id: string,
  ): Promise<void> {
    await this.transactions.detach(user.id, id);
  }
}
