import { Public, TokenService } from '@nestjs/authentication';
import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { minutes, Throttle } from '@nestjs/throttler';
import {
  ApiError,
  ApiInvalidBody,
  ApiRateLimited,
} from '../common/openapi/api-error.decorator.js';
import { AuthService } from './auth.service.js';
import { AuthResponseDto, TokensResponseDto } from './dto/auth-response.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { RegisterDto } from './dto/register.dto.js';

/** Slows down password guessing: attempts per minute and client. */
const PASSWORD_LIMIT = { default: { limit: 10, ttl: minutes(1) } };
const PASSWORD_LIMIT_TEXT = `Límite: ${String(PASSWORD_LIMIT.default.limit)} intentos por minuto por cliente.`;

const REFRESH_TOKEN_DETAILS = [
  'refreshToken should not be empty',
  'refreshToken must be a string',
];

@ApiTags('auth')
@ApiRateLimited()
@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
  ) {}

  @Post('register')
  @Throttle(PASSWORD_LIMIT)
  @ApiOperation({
    summary: 'Crear una cuenta e iniciar sesión',
    description: `Crea el usuario y devuelve sus datos con un par de tokens, así que no hace falta llamar a \`login\` después.

- El correo se guarda sin espacios alrededor y en minúsculas, y no puede repetirse.
- La contraseña lleva de 10 a 128 caracteres, sin exigir símbolos ni mayúsculas: una frase larga sirve.
- ${PASSWORD_LIMIT_TEXT}`,
  })
  @ApiCreatedResponse({
    description: 'Cuenta creada y sesión iniciada',
    type: AuthResponseDto,
  })
  @ApiInvalidBody([
    'name must be longer than or equal to 1 characters',
    'password must be longer than or equal to 10 characters',
    'email must be an email',
  ])
  @ApiError(HttpStatus.CONFLICT, 'El correo ya tiene una cuenta', [
    { summary: 'Correo ya registrado', message: 'Email already registered' },
  ])
  register(@Body() body: RegisterDto): Promise<AuthResponseDto> {
    return this.auth.register(body);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle(PASSWORD_LIMIT)
  @ApiOperation({
    summary: 'Iniciar sesión',
    description: `Comprueba el correo y la contraseña y abre una sesión nueva en este dispositivo. Las sesiones de otros dispositivos siguen abiertas.

- El correo no distingue mayúsculas de minúsculas.
- ${PASSWORD_LIMIT_TEXT}`,
  })
  @ApiOkResponse({ description: 'Sesión iniciada', type: AuthResponseDto })
  @ApiInvalidBody([
    'email must be an email',
    'password should not be empty',
    'password must be a string',
  ])
  @ApiError(
    HttpStatus.UNAUTHORIZED,
    'Correo o contraseña incorrectos. La respuesta es la misma en los dos casos, para no revelar qué correos tienen cuenta.',
    [
      {
        summary: 'Credenciales incorrectas',
        message: 'Invalid email or password',
      },
    ],
  )
  login(@Body() body: LoginDto): Promise<AuthResponseDto> {
    return this.auth.login(body);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Renovar la sesión',
    description: `Cambia un \`refreshToken\` vigente por un par de tokens nuevo. Llámalo cuando el \`accessToken\` venza.

- Cada \`refreshToken\` sirve una sola vez: guarda el nuevo en cada renovación.
- No lances dos renovaciones a la vez. Reutilizar un token cierra esa sesión por seguridad, y hay que iniciar sesión de nuevo.
- La sesión dura 90 días como máximo, aunque se renueve.`,
  })
  @ApiOkResponse({
    description: 'Par de tokens nuevo; el `refreshToken` enviado ya no sirve',
    type: TokensResponseDto,
  })
  @ApiInvalidBody(REFRESH_TOKEN_DETAILS)
  @ApiError(
    HttpStatus.UNAUTHORIZED,
    'El `refreshToken` no sirve. Pide al usuario que inicie sesión de nuevo.',
    [
      {
        summary: 'Desconocido o de una sesión cerrada',
        message: 'Refresh token invalid',
      },
      { summary: 'Vencido', message: 'Refresh token expired' },
      { summary: 'Ya usado', message: 'Refresh token reused' },
    ],
  )
  refresh(@Body() body: RefreshTokenDto): Promise<TokensResponseDto> {
    return this.tokens.refresh(body.refreshToken);
  }

  @Post('logout')
  // Not 204, which can't carry the response envelope.
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cerrar la sesión de este dispositivo',
    description: `Anula el \`refreshToken\`, de modo que la sesión ya no se puede renovar. Las de otros dispositivos siguen abiertas.

- El \`accessToken\` no se anula: vence solo, en 15 minutos o menos. Bórralo del dispositivo.
- Con un token desconocido o ya anulado también responde 200.`,
  })
  @ApiOkResponse({ description: 'Sesión cerrada; `data` es `null`' })
  @ApiInvalidBody(REFRESH_TOKEN_DETAILS)
  async logout(@Body() body: RefreshTokenDto): Promise<void> {
    // Unknown tokens get the same answer (RFC 7009).
    await this.tokens.revoke(body.refreshToken);
  }
}
