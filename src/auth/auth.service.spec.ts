import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { User } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';

const PASSWORD = 'una frase larga y facil';
const TOKENS = { accessToken: 'jwt', refreshToken: 'opaque', expiresIn: 900 };

describe('AuthService', () => {
  const users = {
    create: vi.fn(),
    findCredentials: vi.fn(),
    updatePasswordHash: vi.fn(),
  };
  const tokens = { issue: vi.fn() };
  const hasher = new PasswordHasher({ logN: 10 });
  let service: AuthService;

  const user = (passwordHash: string): User => ({
    id: '3f0c9a52-0000-4000-8000-000000000000',
    name: 'Ana',
    email: 'ana@example.com',
    passwordHash,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  beforeEach(async () => {
    vi.resetAllMocks();
    tokens.issue.mockResolvedValue(TOKENS);
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: users },
        { provide: PasswordHasher, useValue: hasher },
        { provide: TokenService, useValue: tokens },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  it('registers with a hashed password and signs the user in', async () => {
    users.create.mockImplementation(
      ({ passwordHash }: { passwordHash: string }) =>
        Promise.resolve(user(passwordHash)),
    );

    const result = await service.register({
      name: 'Ana',
      email: 'ana@example.com',
      password: PASSWORD,
    });

    const [created] = users.create.mock.calls[0] as [{ passwordHash: string }];
    await expect(hasher.verify(PASSWORD, created.passwordHash)).resolves.toBe(
      true,
    );
    expect(result).toMatchObject(TOKENS);
    expect(JSON.stringify(result)).not.toContain(created.passwordHash);
  });

  it('checks a password even when the email is unknown', async () => {
    users.findCredentials.mockResolvedValue(null);
    const verify = vi.spyOn(hasher, 'verify');

    await expect(
      service.login({ email: 'nobody@example.com', password: PASSWORD }),
    ).rejects.toThrow(UnauthorizedException);
    expect(verify).toHaveBeenCalledWith(PASSWORD, undefined);
    expect(tokens.issue).not.toHaveBeenCalled();
  });

  it('upgrades a hash made with older settings', async () => {
    const old = await new PasswordHasher({ logN: 11 }).hash(PASSWORD);
    users.findCredentials.mockResolvedValue(user(old));

    await service.login({ email: 'ana@example.com', password: PASSWORD });

    expect(users.updatePasswordHash).toHaveBeenCalledOnce();
  });
});
