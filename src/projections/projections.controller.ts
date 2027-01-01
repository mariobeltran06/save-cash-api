import { CurrentUser } from '@nestjs/authentication';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiRateLimited,
  ApiSession,
} from '../common/openapi/api-error.decorator.js';
import { ApiPageWithTotals } from '../common/pagination/api-page.decorator.js';
import { PageWithTotals } from '../common/pagination/page.js';
import { User } from '../users/user.entity.js';
import { BalanceProjectionQueryDto } from './dto/balance-projection-query.dto.js';
import { BalanceProjectionDto } from './dto/balance-projection.dto.js';
import { ProjectionsService } from './projections.service.js';

@ApiTags('projections')
@ApiSession()
@ApiRateLimited()
@Controller('projections')
export class ProjectionsController {
  constructor(private readonly projections: ProjectionsService) {}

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
    {
      summary: 'Cantidad de meses no válida',
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: ['months must not be greater than 60'],
    },
  )
  projectBalance(
    @CurrentUser() user: User,
    @Query() query: BalanceProjectionQueryDto,
  ): Promise<PageWithTotals<BalanceProjectionDto>> {
    return this.projections.projectBalance(user.id, query);
  }
}
