import { CurrentUser } from '@nestjs/authentication';
import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiRateLimited,
  ApiSession,
} from '../common/openapi/api-error.decorator.js';
import { UserResponseDto } from './dto/user-response.dto.js';
import { User } from './user.entity.js';

@ApiTags('users')
@ApiSession()
@ApiRateLimited()
@Controller('users')
export class UsersController {
  @Get('me')
  @ApiOperation({
    summary: 'Ver mi perfil',
    description:
      'Devuelve los datos del dueño del `accessToken`. Sirve para cargar el perfil al abrir la app y para comprobar que la sesión sigue activa. Nunca incluye la contraseña.',
  })
  @ApiOkResponse({
    description: 'Datos del usuario que inició sesión',
    type: UserResponseDto,
  })
  me(@CurrentUser() user: User): UserResponseDto {
    return UserResponseDto.from(user);
  }
}
