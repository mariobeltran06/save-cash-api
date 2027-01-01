import { CurrentUser } from '@nestjs/authentication';
import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiError,
  ApiRateLimited,
  ApiSession,
} from '../common/openapi/api-error.decorator.js';
import { ApiPageWithTotals } from '../common/pagination/api-page.decorator.js';
import { PageWithTotals } from '../common/pagination/page.js';
import { User } from '../users/user.entity.js';
import { DebtsProjectionService } from './debts-projection.service.js';
import { DebtsProjectionQueryDto } from './dto/debts-projection-query.dto.js';
import { DebtsProjectionDto } from './dto/debts-projection.dto.js';
import { ProjectionQueryDto } from './dto/projection-query.dto.js';
import { BalanceProjectionDto } from './dto/balance-projection.dto.js';
import { InvestmentsProjectionQueryDto } from './dto/investments-projection-query.dto.js';
import { InvestmentsProjectionDto } from './dto/investments-projection.dto.js';
import { SavingsProjectionDto } from './dto/savings-projection.dto.js';
import { WhatIfQueryDto } from './dto/what-if-query.dto.js';
import { WhatIfDto } from './dto/what-if.dto.js';
import { ProjectionsService } from './projections.service.js';
import { WealthProjectionsService } from './wealth-projections.service.js';
import { WhatIfService } from './what-if.service.js';

const INVALID_MONTHS = {
  summary: 'Cantidad de meses no válida',
  message: 'Validation failed',
  code: 'VALIDATION_ERROR',
  details: ['months must not be greater than 60'],
};

@ApiTags('projections')
@ApiSession()
@ApiRateLimited()
@Controller('projections')
export class ProjectionsController {
  constructor(
    private readonly projections: ProjectionsService,
    private readonly wealth: WealthProjectionsService,
    private readonly debts: DebtsProjectionService,
    private readonly whatIf: WhatIfService,
  ) {}

  @Get('balance')
  @ApiOperation({
    summary: 'Ver el balance futuro por mes',
    description: `Calcula cuánto tendrías disponible al terminar cada mes, desde el actual. No guarda ni cambia nada.

Cada mes empieza con el balance del anterior y tiene las mismas sumas que \`GET /api/v1/transactions/summary\`. Se calcula con:

| Qué | De dónde sale |
| --- | --- |
| Lo ya registrado | Todos tus movimientos, también los que tienen una fecha futura |
| Ingresos y gastos fijos | Los activos de \`/recurring-transactions\`, en cada fecha que falta. En pausa o terminados no cuentan |
| Los demás ingresos y gastos | El promedio de los últimos 3 meses completos. En cada mes se agrega solo lo que falta para llegar a él |
| Préstamos, créditos, extrafinanciamientos y deudas con Hacienda | Las cuotas que faltan, con sus intereses, hasta terminar de pagar. Lo atrasado se paga este mes |
| Lo que prestaste | Sus cuotas entran en la fecha acordada, y las atrasadas, este mes |
| Empeños | Recuperas el artículo en su fecha límite, pagando todo lo que se debe |
| Tarjetas de crédito | Las compras ya son gastos, así que pagarlas no resta otra vez. Solo resta lo que ya debías al registrar la tarjeta, en su próxima fecha de pago |

**El promedio**

- Si llevas menos de 3 meses completos, se usan los que haya (\`averageMonths\`). Si empezaste este mes, es cero: solo cuentan los fijos, las deudas y lo ya registrado.
- No incluye lo que registró un gasto o ingreso fijo, porque ya se cuenta aparte.
- Tampoco lo que anotabas a mano antes de crear el fijo, como el salario de los meses anteriores. Se reconoce porque es del mismo tipo, tiene la misma categoría o el mismo nombre, y su monto varía 20 % como máximo.
- Tampoco lo pagado con una cuenta de ahorro, que no cambia lo disponible, ni el ingreso de un empeño perdido.

**Lo que no supone**

- Aportes nuevos a ahorros o inversiones, ni retiros de depósitos a plazo.
- Deudas con \`affectsBalance: false\`, igual que en el balance del mes.
- Al terminar de pagar un préstamo o un crédito, el balance del mes deja de contarlo por completo, con sus intereses. Aquí sus pagos siguen restando, porque ese dinero ya salió.

Los meses llegan por páginas, del más próximo al más lejano. Al pasar de página, repite el mismo \`months\`.`,
  })
  @ApiPageWithTotals(
    BalanceProjectionDto,
    'Los totales de la proyección y una página de meses',
    INVALID_MONTHS,
  )
  projectBalance(
    @CurrentUser() user: User,
    @Query() query: ProjectionQueryDto,
  ): Promise<PageWithTotals<BalanceProjectionDto>> {
    return this.projections.projectBalance(user.id, query);
  }

  @Get('savings')
  @ApiOperation({
    summary: 'Ver cuánto tendrías ahorrado por mes',
    description: `Calcula cuánto tendrías en tus cuentas de ahorro y depósitos a plazo al terminar cada mes, desde el actual, si sigues ahorrando igual. No guarda ni cambia nada.

| Qué | Cómo se calcula |
| --- | --- |
| Cuentas de ahorro | El saldo de hoy, más lo que ahorras al mes, más el interés de su tasa. Sin tasa no gana interés |
| Lo que ahorras al mes | El promedio de depósitos menos retiros de los últimos 3 meses de cada cuenta, o desde su \`date\` si es más nueva |
| Depósitos a plazo | Su monto, y desde la fecha de vencimiento, también el interés que paga el banco |

- \`accounts\` y \`deposits\` traen el detalle de cada cuenta y de cada depósito: lo que tiene hoy y lo que tendría al terminar el último mes. Llegan completos en cada página.
- En cada cuenta es el mismo cálculo que \`projectedBalance\` en sus metas.
- El promedio no incluye los intereses ni el dinero que se mueve una sola vez: abrir o retirar un depósito a plazo, empezar una inversión o retirar de ella.
- Si sacas más de lo que apartas, la cuenta baja hasta cero, nunca menos.
- Un depósito vencido se queda con lo que tiene: no se supone que lo renuevas.
- Si un depósito paga los intereses cada mes, no se suman, porque el banco te los entrega aparte.
- No cuentan las cuentas cerradas, las de \`/bank-accounts\` ni los movimientos con fecha futura.

Los meses llegan por páginas, del más próximo al más lejano. Al pasar de página, repite el mismo \`months\`.`,
  })
  @ApiPageWithTotals(
    SavingsProjectionDto,
    'Los totales de la proyección y una página de meses',
    INVALID_MONTHS,
  )
  projectSavings(
    @CurrentUser() user: User,
    @Query() query: ProjectionQueryDto,
  ): Promise<PageWithTotals<SavingsProjectionDto>> {
    return this.wealth.projectSavings(user.id, query);
  }

  @Get('investments')
  @ApiOperation({
    summary: 'Ver cuánto tendrías invertido por mes',
    description: `Calcula cuánto tendrías en tus inversiones al terminar cada mes, desde el actual, si sigues aportando igual. No guarda ni cambia nada.

Tú indicas el rendimiento que esperas al año en \`annualReturn\`. Como no es seguro, llegan tres casos:

| Caso | Rendimiento al año | Con \`annualReturn=8\` |
| --- | --- | --- |
| \`low\` | \`annualReturn\` menos \`margin\` | 3 % |
| \`expected\` | \`annualReturn\` | 8 % |
| \`high\` | \`annualReturn\` más \`margin\` | 13 % |

- \`margin\` es 5 si no lo envías. El caso bajo puede ser una pérdida.
- Cada inversión parte de lo que quedó después de su último retiro, más lo agregado desde entonces. Si nunca has retirado, parte de lo invertido, porque la ganancia todavía no se conoce.
- Lo que aportas al mes es el promedio de los últimos 3 meses, o desde que empezó la inversión si es más nueva. No incluye el monto con el que empezó.
- La ganancia se reinvierte: con 8 % al año, $1000.00 son $1080.00 en 12 meses y $1166.40 en 24.
- No supone retiros ni cuenta las inversiones que ya cerraste.
- \`investments\` trae el detalle de cada inversión, completo en cada página, y juntas suman los totales.
- Si una rinde distinto, envía su rendimiento en \`returns\`, como \`returns=<id>:12\`, y repítelo para cada una: \`?annualReturn=8&returns=<id>:12&returns=<otro id>:4\`. Las demás usan \`annualReturn\`, y \`margin\` es igual para todas.
- Para ver mes a mes una sola, envía \`investmentId\`.

Los meses llegan por páginas, del más próximo al más lejano. Al pasar de página, repite los mismos parámetros.`,
  })
  @ApiPageWithTotals(
    InvestmentsProjectionDto,
    'Los totales de la proyección y una página de meses',
    INVALID_MONTHS,
    {
      summary: 'Falta el rendimiento o no es válido',
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: [
        'annualReturn must be a string with a percentage from 0 to 100 with up to 2 decimals, such as "10.50"',
      ],
    },
  )
  @ApiError(
    HttpStatus.NOT_FOUND,
    'No existe una inversión con el `id` de `investmentId` o de `returns`, o es de otro usuario. Con `investmentId`, `returns` solo puede tener esa',
    [{ summary: 'Inversión no encontrada', message: 'Investment not found' }],
  )
  projectInvestments(
    @CurrentUser() user: User,
    @Query() query: InvestmentsProjectionQueryDto,
  ): Promise<PageWithTotals<InvestmentsProjectionDto>> {
    return this.wealth.projectInvestments(user.id, query);
  }

  @Get('debts')
  @ApiOperation({
    summary: 'Ver cuándo terminas de pagar tus deudas',
    description: `Calcula en qué fecha terminas de pagar cada deuda y cuánto pagarías en intereses, si sigues pagando lo acordado. No guarda ni cambia nada.

| Deuda | Cómo se paga |
| --- | --- |
| Préstamos que recibiste | Su cuota en cada fecha, hasta no deber nada |
| Créditos, extrafinanciamientos y deudas con Hacienda | Las cuotas que faltan de su tabla de amortización |
| Empeños | Recuperas el artículo en su fecha límite, pagando todo lo que se debe |
| Tarjetas de crédito | De contado: cada estado de cuenta completo en su fecha de pago, sin intereses |

- Lo atrasado se paga hoy, con su mora.
- \`debts\` trae el detalle de cada deuda hasta su último pago, aunque sea después del último mes. Llega completo en cada página.
- \`months\` solo decide cuántos meses tiene la lista: lo que pagarías en cada uno y lo que todavía deberías.
- Si una cuota no alcanza para terminar en 50 años, casi siempre porque no cubre ni los intereses, su \`payoffDate\` es \`null\`, y también lo son los totales.
- Cuentan también las deudas con \`affectsBalance: false\`, porque igual las debes. No cuenta lo que prestaste a otros.

**Tarjetas de crédito**

- Cuenta lo que debes hoy, sin compras nuevas.
- Si no la pagas de contado, envía cuánto pagarías al mes en \`cardPayments\`, como \`cardPayments=<id>:50\`, y repítelo para cada una. Lo que quede de cada estado de cuenta paga la tasa de la tarjeta por día, desde su corte.
- Ese interés es un aproximado. No incluye el seguro, la comisión por sobregiro ni la mora futura.

Los meses llegan por páginas, del más próximo al más lejano. Al pasar de página, repite los mismos parámetros.`,
  })
  @ApiPageWithTotals(
    DebtsProjectionDto,
    'Los totales de la proyección y una página de meses',
    INVALID_MONTHS,
    {
      summary: 'El pago de una tarjeta no es válido',
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: [
        'each value in cardPayments must be the id of a credit card and a positive amount of up to 10 digits and 2 decimals, such as "019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47:50"',
      ],
    },
  )
  @ApiError(
    HttpStatus.NOT_FOUND,
    'No existe una tarjeta con un `id` de `cardPayments`, o es de otro usuario',
    [{ summary: 'Tarjeta no encontrada', message: 'Credit card not found' }],
  )
  projectDebts(
    @CurrentUser() user: User,
    @Query() query: DebtsProjectionQueryDto,
  ): Promise<PageWithTotals<DebtsProjectionDto>> {
    return this.debts.projectDebts(user.id, query);
  }

  @Get('what-if')
  @ApiOperation({
    summary: 'Ver qué pasaría si ahorras más o pagas extra',
    description: `Compara cómo te iría si todo sigue como hoy (\`without\`) y con los cambios que quieres probar (\`with\`). No guarda ni cambia nada.

| Qué quieres probar | Qué enviar |
| --- | --- |
| Ahorrar $50.00 más al mes en una cuenta | \`extraSavings=<id>:50\` |
| Pagar $100.00 extra a una deuda, todos los meses | \`extraPayments=<id>:100\` |
| Pagar $500.00 extra a una deuda, una sola vez | \`oneTimePayments=<id>:500\` |

Puedes combinarlos y repetir cada uno: \`?extraSavings=<id>:50&extraPayments=<id>:100&extraPayments=<otro id>:25\`. Sin ninguno, los dos casos son iguales.

**De dónde salen los números**

- \`without\` es lo mismo que calculan \`GET /projections/balance\`, \`/projections/savings\` y \`/projections/debts\`.
- \`finalBalance\`, \`finalSavings\` y \`finalDebt\` son al terminar el último mes de \`months\`. \`debtInterest\`, \`payoffDate\` y el detalle de \`debts\` llegan hasta el último pago, aunque sea después.

**Ahorrar más**

- Lo extra sale de tu balance y entra en la cuenta, donde gana el interés de su tasa.
- De este mes solo cuenta la parte que falta: si queda la mitad, son $25.00 de $50.00.

**Pagar extra a una deuda**

- El pago extra va con la próxima cuota que no esté atrasada, y el de cada mes, con la primera cuota del mes. Nunca pagas más de lo que debes.
- En créditos, extrafinanciamientos y deudas con Hacienda va solo a capital. Se acorta el plazo o baja la cuota, según el \`extraPaymentEffect\` de cada uno.
- Sale de tu balance. Cuando terminas antes, las cuotas que ya no pagas se quedan en él.
- Las deudas con \`affectsBalance: false\` y las tarjetas no cambian el balance, igual que en \`/projections/balance\`: las compras de una tarjeta ya son gastos.
- Una tarjeta que pagas de contado no acepta extra. Si pagas menos, envía lo que pagas hoy en \`cardPayments\`, como \`cardPayments=<id>:50\`, que cuenta en los dos casos, y lo extra aparte.
- Un empeño tampoco acepta extra, porque se supone que lo recuperas completo en su fecha límite.

Los meses llegan por páginas, del más próximo al más lejano. Al pasar de página, repite los mismos parámetros.`,
  })
  @ApiPageWithTotals(
    WhatIfDto,
    'La comparación al final del periodo y una página de meses',
    INVALID_MONTHS,
    {
      summary: 'Un cambio no es válido',
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: [
        'each value in extraPayments must be the id of a debt and a positive amount of up to 10 digits and 2 decimals, such as "019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47:50"',
      ],
    },
    {
      summary: 'La deuda es un empeño o una tarjeta que se paga de contado',
      message: 'That debt does not take extra payments',
      code: 'EXTRA_PAYMENT_NOT_ALLOWED',
    },
  )
  @ApiError(
    HttpStatus.NOT_FOUND,
    'Un `id` no existe, es de otro usuario, es de una cuenta cerrada o es de una deuda que ya pagaste',
    [
      { summary: 'Deuda no encontrada', message: 'Debt not found' },
      {
        summary: 'Cuenta de ahorro no encontrada',
        message: 'Savings account not found',
      },
      {
        summary: 'Tarjeta de `cardPayments` no encontrada',
        message: 'Credit card not found',
      },
    ],
  )
  compareWhatIf(
    @CurrentUser() user: User,
    @Query() query: WhatIfQueryDto,
  ): Promise<PageWithTotals<WhatIfDto>> {
    return this.whatIf.compare(user.id, query);
  }
}
