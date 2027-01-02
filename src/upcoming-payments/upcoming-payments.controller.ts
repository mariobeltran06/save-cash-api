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
import { UpcomingPaymentsQueryDto } from './dto/upcoming-payments-query.dto.js';
import { UpcomingPaymentsDto } from './dto/upcoming-payments.dto.js';
import { UpcomingPaymentsService } from './upcoming-payments.service.js';

@ApiTags('upcoming-payments')
@ApiSession()
@ApiRateLimited()
@Controller('upcoming-payments')
export class UpcomingPaymentsController {
  constructor(private readonly payments: UpcomingPaymentsService) {}

  @Get()
  @ApiOperation({
    summary: 'Ver todo lo que vence pronto',
    description: `Junta en una sola lista lo que tienes que pagar desde hoy hasta dentro de \`days\` días, y todo lo atrasado. No guarda ni cambia nada.

| Qué | Cuándo vence y cuánto es |
| --- | --- |
| Préstamos que recibiste | Cada cuota, en su fecha. Nunca más de lo que debes |
| Créditos, extrafinanciamientos y deudas con Hacienda | Cada cuota de su tabla de amortización. Si hay mora, va en la más atrasada |
| Tarjetas de crédito | Lo que falta del último estado de cuenta en su fecha de pago, con el mínimo en \`minimumAmount\`. Lo que va del siguiente llega con \`isEstimated: true\` |
| Empeños | Todo lo que se debe para recuperar el artículo, en su fecha límite |
| Gastos fijos activos | Cada fecha que falta, desde mañana: los de hoy ya se registraron solos |

- Cada cuota es un elemento aparte: si debes dos, llegan las dos.
- Si pasa la fecha de una tarjeta y ya cubriste el mínimo, lo que falta pasa a la fecha siguiente.
- Los montos de una tarjeta no incluyen los intereses que el banco podría cobrarte: están en \`estimatedCharges\`, en \`/credit-cards\`.
- Un gasto fijo que se cobra a una tarjeta trae su \`creditCardId\`. Todavía no está en lo que debes de ella, así que no se cuenta dos veces.
- Cuentan también las deudas con \`affectsBalance: false\`, porque igual las debes. No cuentan lo que prestaste a otros, tus ingresos ni los gastos que ya registraste con fecha futura.

Los pagos llegan por páginas, del más atrasado al más lejano, y los totales suman todas. Al pasar de página, repite el mismo \`days\`.`,
  })
  @ApiPageWithTotals(UpcomingPaymentsDto, 'Los totales y una página de pagos', {
    summary: 'Cantidad de días no válida',
    message: 'Validation failed',
    code: 'VALIDATION_ERROR',
    details: ['days must not be greater than 365'],
  })
  list(
    @CurrentUser() user: User,
    @Query() query: UpcomingPaymentsQueryDto,
  ): Promise<PageWithTotals<UpcomingPaymentsDto>> {
    return this.payments.list(user.id, query);
  }
}
