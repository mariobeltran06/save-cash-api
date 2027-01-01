import { TokenService } from '@nestjs/authentication';
import { INestApplication } from '@nestjs/common';
import { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { CategoriesService } from '../src/categories/categories.service.js';
import { CategoryResponseDto } from '../src/categories/dto/category-response.dto.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import { TransactionResponseDto } from '../src/transactions/dto/transaction-response.dto.js';
import { TransactionType } from '../src/transactions/transaction-type.js';
import { User } from '../src/users/user.entity.js';
import { UsersService } from '../src/users/users.service.js';

const PATH = '/api/v1/categories';
const UNKNOWN = '019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
const PETS = { type: TransactionType.Expense, name: ' Mascotas ' };
const LUNCH = { type: 'expense', amount: '5', date: '2026-01-15' };

const dataOf = ({ body }: Response): unknown => {
  const { data } = body as SuccessEnvelope<unknown>;
  if (!data) throw new Error('The response has no data');
  return data;
};

const namesOf = (response: Response) =>
  (dataOf(response) as CategoryResponseDto[]).map(({ name }) => name);

describe('Categories (e2e)', () => {
  let app: INestApplication<App>;
  let ana: User;
  let luis: User;
  let anaToken: string;
  let luisToken: string;

  const call = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    body?: object,
    token = anaToken,
  ): Promise<Response> =>
    request(app.getHttpServer())
      [method](path)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  const create = (user: User, type: TransactionType, name: string) =>
    app.get(CategoriesService).create(user.id, { type, name });

  const signUp = async (name: string): Promise<[User, string]> => {
    const user = await app.get(UsersService).create({
      name,
      email: `${name}@example.com`,
      passwordHash: '-',
    });
    const { accessToken } = await app.get(TokenService).issue(user.id);
    return [user, accessToken];
  };

  // A new app each time, because the limit is 5 requests per minute and route.
  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.get(DataSource).getRepository(User).deleteAll();
    [ana, anaToken] = await signUp('ana');
    [luis, luisToken] = await signUp('luis');
  });

  afterEach(async () => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.close();
  });

  it('starts with the default ones, in Spanish order and by pages', async () => {
    await create(ana, TransactionType.Income, 'árbitro');

    const incomes = await call('get', `${PATH}?type=income`);
    const first = await call('get', `${PATH}?type=income&limit=2`);
    const { meta } = first.body as SuccessEnvelope<unknown>;
    const next = await call(
      'get',
      `${PATH}?type=income&limit=2&cursor=${meta?.nextCursor ?? ''}`,
    );
    const all = await call('get', PATH);

    expect(namesOf(incomes)).toEqual([
      'árbitro',
      'Negocio',
      'Otros',
      'Regalos',
      'Remesas',
      'Salario',
    ]);
    expect(namesOf(first)).toEqual(['árbitro', 'Negocio']);
    expect(namesOf(next)).toEqual(['Otros', 'Regalos']);
    expect(namesOf(all)).toHaveLength(15);
  });

  it('creates, reads, renames and deletes a category', async () => {
    const created = await call('post', PATH, PETS);
    expect(created.status).toBe(201);
    const category = dataOf(created) as CategoryResponseDto;
    // The exact body: no owner.
    expect(category).toEqual({
      id: expect.any(String) as string,
      type: 'expense',
      name: 'Mascotas',
      createdAt: expect.any(String) as string,
      updatedAt: expect.any(String) as string,
    });

    const path = `${PATH}/${category.id}`;
    expect(dataOf(await call('get', path))).toEqual(category);
    // Its own name, with other capitals, isn't taken.
    const renamed = await call('patch', path, { name: 'MASCOTAS' });
    expect(dataOf(renamed)).toMatchObject({ name: 'MASCOTAS' });

    expect((await call('delete', path)).status).toBe(200);
    expect((await call('get', path)).status).toBe(404);
  });

  it('allows a name once per user and type', async () => {
    const education = { type: 'expense', name: 'EDUCACIÓN' };
    const other = await create(ana, TransactionType.Expense, 'Mascotas');
    await create(luis, TransactionType.Expense, 'Mascotas');
    await create(ana, TransactionType.Income, 'Mascotas');

    const repeated = await call('post', PATH, education);
    const renamed = await call('patch', `${PATH}/${other.id}`, {
      name: 'otros',
    });

    expect([repeated.status, renamed.status]).toEqual([409, 409]);
  });

  it('hides the categories of other users', async () => {
    const { id } = await create(ana, TransactionType.Expense, 'Mascotas');
    const path = `${PATH}/${id}`;

    const answers = [
      await call('get', path, undefined, luisToken),
      await call('patch', path, { name: 'x' }, luisToken),
      await call('delete', path, undefined, luisToken),
      await call(
        'post',
        '/api/v1/transactions',
        { ...LUNCH, categoryId: id },
        luisToken,
      ),
    ];

    expect(answers.map(({ status }) => status)).toEqual([404, 404, 404, 400]);
    expect(namesOf(await call('get', PATH, undefined, luisToken))).toHaveLength(
      13,
    );
    expect(dataOf(await call('get', path))).toMatchObject({ name: 'Mascotas' });
  });

  describe('in a transaction', () => {
    const TRANSACTIONS = '/api/v1/transactions';
    let path: string;
    let categoryId: string;

    const categoryOf = (response: Response) =>
      (dataOf(response) as TransactionResponseDto).category;

    beforeEach(async () => {
      const category = await create(ana, TransactionType.Expense, 'Mascotas');
      categoryId = category.id;
      const created = await call('post', TRANSACTIONS, {
        ...LUNCH,
        categoryId,
      });
      path = `${TRANSACTIONS}/${(dataOf(created) as TransactionResponseDto).id}`;
    });

    it('comes with its name', async () => {
      const category = categoryOf(await call('get', path));

      expect(category).toEqual({ id: categoryId, name: 'Mascotas' });
    });

    it('filters the list', async () => {
      await call('post', TRANSACTIONS, LUNCH);

      const all = await call('get', TRANSACTIONS);
      const pets = await call(
        'get',
        `${TRANSACTIONS}?categoryId=${categoryId}`,
      );

      const categories = (response: Response) =>
        (dataOf(response) as TransactionResponseDto[]).map(
          ({ category }) => category?.name,
        );
      expect(categories(all)).toEqual([undefined, 'Mascotas']);
      expect(categories(pets)).toEqual(['Mascotas']);
    });

    it('stays without a category, and nothing else, when it is deleted', async () => {
      await call('delete', `${PATH}/${categoryId}`);

      expect(dataOf(await call('get', path))).toMatchObject({
        type: 'expense',
        amount: '5.00',
        category: null,
      });
    });

    it('is kept, cleared or replaced with the type', async () => {
      const salary = await create(ana, TransactionType.Income, 'Beca');

      const sameType = await call('patch', path, { type: 'expense' });
      const wrongType = await call('patch', path, { categoryId: salary.id });
      const otherType = await call('patch', path, { type: 'income' });
      const both = await call('patch', path, { type: 'expense', categoryId });
      const cleared = await call('patch', path, { categoryId: null });

      expect(categoryOf(sameType)?.name).toBe('Mascotas');
      expect(wrongType.body).toMatchObject({
        statusCode: 400,
        error: { code: 'INVALID_CATEGORY' },
      });
      expect(dataOf(otherType)).toMatchObject({
        type: 'income',
        category: null,
      });
      expect(categoryOf(both)?.name).toBe('Mascotas');
      expect(categoryOf(cleared)).toBeNull();
    });
  });

  it('documents the errors it really answers', async () => {
    const docs = await request(app.getHttpServer()).get('/docs-json');
    const { paths } = docs.body as OpenAPIObject;
    const { id } = await create(ana, TransactionType.Expense, 'Mascotas');
    const unknown = `${PATH}/${UNKNOWN}`;

    const answers = [
      ['', 'post', 400, await call('post', PATH, { name: ' ' })],
      ['', 'post', 409, await call('post', PATH, PETS)],
      ['', 'post', 401, await call('post', PATH, PETS, 'x')],
      ['/{id}', 'get', 404, await call('get', `${PATH}/not-a-uuid`)],
      ['/{id}', 'patch', 400, await call('patch', unknown, { name: '' })],
      ['/{id}', 'patch', 404, await call('patch', unknown, { name: 'x' })],
      [
        '/{id}',
        'patch',
        409,
        await call('patch', `${PATH}/${id}`, { name: 'Otros' }),
      ],
      ['/{id}', 'delete', 404, await call('delete', unknown)],
    ] as const;

    for (const [route, method, status, response] of answers) {
      expect(response.status).toBe(status);
      const documented = paths[PATH + route]?.[method]?.responses[status];
      expect(documented).toHaveProperty(
        ['content', 'application/json', 'examples'],
        expect.toSatisfy((examples: Record<string, { value: unknown }>) =>
          Object.values(examples).some(
            ({ value }) =>
              JSON.stringify(value) === JSON.stringify(response.body),
          ),
        ),
      );
    }
  });
});
