import { Public, TokenService } from '@nestjs/authentication';
import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { minutes, Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service.js';
import { AuthResponseDto, TokensResponseDto } from './dto/auth-response.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { RegisterDto } from './dto/register.dto.js';

/** Slows down password guessing: attempts per minute and client. */
const PASSWORD_LIMIT = { default: { limit: 10, ttl: minutes(1) } };

@ApiTags('auth')
@ApiBadRequestResponse({ description: 'Datos no válidos' })
@ApiTooManyRequestsResponse({ description: 'Demasiados intentos' })
@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
  ) {}

  @Post('register')
  @Throttle(PASSWORD_LIMIT)
  @ApiOperation({ summary: 'Crear una cuenta e iniciar sesión' })
  @ApiCreatedResponse({ type: AuthResponseDto })
  @ApiConflictResponse({ description: 'El correo ya está registrado' })
  register(@Body() body: RegisterDto): Promise<AuthResponseDto> {
    return this.auth.register(body);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle(PASSWORD_LIMIT)
  @ApiOperation({ summary: 'Iniciar sesión' })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiUnauthorizedResponse({ description: 'Correo o contraseña incorrectos' })
  login(@Body() body: LoginDto): Promise<AuthResponseDto> {
    return this.auth.login(body);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Renovar la sesión',
    description:
      'Cada refreshToken sirve una vez. Si se usa de nuevo, se cierra esa sesión por seguridad.',
  })
  @ApiOkResponse({ type: TokensResponseDto })
  @ApiUnauthorizedResponse({ description: 'refreshToken vencido o ya usado' })
  refresh(@Body() body: RefreshTokenDto): Promise<TokensResponseDto> {
    return this.tokens.refresh(body.refreshToken);
  }

  @Post('logout')
  // Not 204, which can't carry the response envelope.
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cerrar la sesión de este dispositivo',
    description:
      'El refreshToken deja de servir. El accessToken vence solo, en 15 minutos o menos.',
  })
  @ApiOkResponse({ description: 'Sesión cerrada' })
  async logout(@Body() body: RefreshTokenDto): Promise<void> {
    // Unknown tokens get the same answer (RFC 7009).
    await this.tokens.revoke(body.refreshToken);
  }
}
