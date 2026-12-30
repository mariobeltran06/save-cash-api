import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { UserResponseDto } from '../users/dto/user-response.dto.js';
import { User } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import { AuthResponseDto } from './dto/auth-response.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async register({
    name,
    email,
    password,
  }: RegisterDto): Promise<AuthResponseDto> {
    const passwordHash = await this.passwordHasher.hash(password);
    return this.signIn(await this.users.create({ name, email, passwordHash }));
  }

  async login({ email, password }: LoginDto): Promise<AuthResponseDto> {
    const user = await this.users.findCredentials(email);
    // Without a user this checks a dummy hash, so the response time doesn't
    // reveal which emails are registered.
    const valid = await this.passwordHasher.verify(
      password,
      user?.passwordHash,
    );
    if (!user?.passwordHash || !valid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (this.passwordHasher.needsRehash(user.passwordHash)) {
      await this.users.updatePasswordHash(
        user.id,
        await this.passwordHasher.hash(password),
      );
    }
    return this.signIn(user);
  }

  private async signIn(user: User): Promise<AuthResponseDto> {
    const tokens = await this.tokens.issue(user.id, { method: 'password' });
    return { ...tokens, user: UserResponseDto.from(user) };
  }
}
