import { Public } from '@nestjs/authentication';
import { Controller, Get, HttpStatus, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  HealthCheck,
  HealthCheckResult,
  HealthCheckService,
  TypeOrmHealthIndicator,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiError } from '../common/openapi/api-error.decorator.js';
import {
  LiveResponseDto,
  ReadyResponseDto,
} from './dto/health-response.dto.js';

/** Terminus documents its answer in English and without our envelope. */
const UNDOCUMENTED = { swaggerDocumentation: false };

@ApiTags('health')
@SkipThrottle()
@Public()
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly database: TypeOrmHealthIndicator,
  ) {}

  /** The process is up. Doesn't touch the database. */
  @Get('live')
  @HealthCheck(UNDOCUMENTED)
  @ApiOperation({
    summary: 'Saber si el proceso está vivo',
    description:
      'Responde 200 mientras el proceso atienda peticiones. No consulta la base de datos, para que una caída de PostgreSQL no reinicie la API. Úsalo como *liveness probe*.',
  })
  @ApiOkResponse({ description: 'El proceso está vivo', type: LiveResponseDto })
  live(): Promise<HealthCheckResult> {
    return this.health.check([]);
  }

  /** The API can serve traffic: PostgreSQL answers. */
  @Get('ready')
  @HealthCheck(UNDOCUMENTED)
  @ApiOperation({
    summary: 'Saber si la API puede atender peticiones',
    description:
      'Comprueba que PostgreSQL responda en menos de 1,5 segundos. Úsalo como *readiness probe*: con un 503, el balanceador deja de enviar tráfico a esta instancia hasta que se recupere.',
  })
  @ApiOkResponse({
    description: 'La API y la base de datos responden',
    type: ReadyResponseDto,
  })
  @ApiError(
    HttpStatus.SERVICE_UNAVAILABLE,
    'Una dependencia no responde. `error.details` dice cuál.',
    [
      {
        summary: 'Base de datos caída',
        message: 'Service Unavailable',
        details: ['database is down'],
      },
    ],
  )
  ready(): Promise<HealthCheckResult> {
    return this.health.check([
      () => this.database.pingCheck('database').withTimeout(1500),
    ]);
  }
}
