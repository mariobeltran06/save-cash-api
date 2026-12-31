import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError } from 'typeorm';
import { Category } from '../categories/category.entity.js';
import { User } from './user.entity.js';
import { UsersService } from './users.service.js';

describe('UsersService', () => {
  const save = vi.fn();
  const insert = vi.fn();
  const update = vi.fn();
  const manager = {
    save,
    insert,
    create: (_: unknown, user: Partial<User>) => user,
    transaction: (work: (own: unknown) => unknown) => work(manager),
  };
  let service: UsersService;

  const failure = (code: string) =>
    new QueryFailedError('INSERT', [], Object.assign(new Error(), { code }));
  const create = () =>
    service.create({
      name: 'Ana',
      email: 'ana@example.com',
      passwordHash: '-',
    });

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: getRepositoryToken(User),
          useValue: { update, manager },
        },
      ],
    }).compile();
    service = moduleRef.get(UsersService);
  });

  it('gives a new user its first categories', async () => {
    save.mockResolvedValue({ id: 'some-id' });

    await create();

    expect(insert).toHaveBeenCalledWith(
      Category,
      expect.arrayContaining([
        { userId: 'some-id', type: 'expense', name: 'Transporte' },
        { userId: 'some-id', type: 'income', name: 'Salario' },
      ]),
    );
  });

  it('answers 409 when the email is taken', async () => {
    save.mockRejectedValue(failure('23505'));

    await expect(create()).rejects.toThrow(ConflictException);
  });

  it('changes only the password hash, and never brings back a deleted user', async () => {
    await service.updatePasswordHash('some-id', 'new-hash');

    expect(update).toHaveBeenCalledWith(
      { id: 'some-id' },
      { passwordHash: 'new-hash' },
    );
    expect(save).not.toHaveBeenCalled();
  });

  it('does not hide other database errors', async () => {
    const error = failure('08006');
    save.mockRejectedValue(error);

    await expect(create()).rejects.toBe(error);
  });
});
