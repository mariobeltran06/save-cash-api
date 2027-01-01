import { Public } from '@nestjs/authentication';
import { Controller, Get, INestApplication, Query } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SkipThrottle } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource, SelectQueryBuilder } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { RefreshTokenFamily } from '../src/auth/refresh-token-family.entity.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { ApiPage } from '../src/common/pagination/api-page.decorator.js';
import { encodeCursor } from '../src/common/pagination/cursor.js';
import { PageQueryDto } from '../src/common/pagination/page-query.dto.js';
import { Page } from '../src/common/pagination/page.js';
import { paginate } from '../src/common/pagination/paginate.js';
import { configureApp } from '../src/configure-app.js';
import { UserResponseDto } from '../src/users/dto/user-response.dto.js';
import { User } from '../src/users/user.entity.js';

/** A route with an OR in its filters and rows with equal dates. */
@Public()
@SkipThrottle()
@Controller('probe')
class ProbeController {
  constructor(private readonly database: DataSource) {}

  @Get()
  @ApiPage(UserResponseDto, 'Usuarios')
  async list(@Query() query: PageQueryDto): Promise<Page<UserResponseDto>> {
    const users = this.database
      .getRepository(User)
      .createQueryBuilder('user')
      .where('user.name = :a', { a: 'A' })
      .orWhere('user.name = :b', { b: 'B' });
    const page = await paginate(users, query, 'createdAt');
    return page.map((user) => UserResponseDto.from(user));
  }
}

describe('Pagination (e2e)', () => {
  let app: INestApplication<App>;
  let database: DataSource;

  const list = (
    query: object = {},
  ): Promise<{ status: number; body: unknown }> =>
    request(app.getHttpServer()).get('/api/v1/probe').query(query);

  const users = (): SelectQueryBuilder<User> =>
    database.getRepository(User).createQueryBuilder('user');

  /** Follows the cursors to the end. Returns the emails of each page. */
  const readAll = async (limit: number): Promise<string[][]> => {
    const pages: string[][] = [];
    let cursor: string | null | undefined;
    do {
      const { body } = await list({
        limit,
        ...(cursor && { cursor }),
      });
      const { data, meta } = body as SuccessEnvelope<UserResponseDto[]>;
      pages.push((data ?? []).map(({ email }) => email));
      cursor = meta?.nextCursor;
    } while (cursor && pages.length < 10);
    return pages;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    database = app.get(DataSource);
  });

  beforeEach(async () => {
    await database.getRepository(User).deleteAll();
    // 1 and 2 differ only in microseconds; 3, 4 and 5 are simultaneous.
    await database.query(`
      INSERT INTO users (name, email, password_hash, created_at) VALUES
        ('A', '1', '-', '2026-01-02 00:00:00.000002Z'),
        ('B', '2', '-', '2026-01-02 00:00:00.000001Z'),
        ('A', '3', '-', '2026-01-01Z'),
        ('B', '4', '-', '2026-01-01Z'),
        ('A', '5', '-', '2026-01-01Z'),
        ('C', 'filtered out', '-', '2025-01-01Z')`);
  });

  afterAll(async () => {
    await database.getRepository(User).deleteAll();
    await app.close();
  });

  it.each([1, 2, 3])('reads every row once, %i at a time', async (limit) => {
    const pages = await readAll(limit);

    expect(pages).toHaveLength(Math.ceil(5 / limit));
    expect(pages.flat().slice(0, 2)).toEqual(['1', '2']);
    expect(pages.flat().sort()).toEqual(['1', '2', '3', '4', '5']);
  });

  it('answers the page in data and its position in meta', async () => {
    const first = await list({ limit: 4 });
    const whole = await list({ limit: 5 });

    expect(first.body).toMatchObject({
      success: true,
      error: null,
      meta: {
        limit: 4,
        nextCursor: expect.any(String) as string,
        hasMore: true,
      },
    });
    expect((whole.body as SuccessEnvelope<unknown>).meta).toEqual({
      limit: 5,
      nextCursor: null,
      hasMore: false,
    });
  });

  it('answers an empty list with the default limit', async () => {
    await database.getRepository(User).deleteAll();

    const { body } = await list();

    expect(body).toMatchObject({
      data: [],
      meta: { limit: 20, nextCursor: null, hasMore: false },
    });
  });

  it('does not repeat rows when new ones arrive between pages', async () => {
    const { body } = await list({ limit: 1 });
    const { meta } = body as SuccessEnvelope<unknown>;
    await database.query(
      `INSERT INTO users (name, email, password_hash) VALUES ('A', 'new', '-')`,
    );

    const next = await list({ limit: 1, cursor: meta?.nextCursor });

    expect(next.body).toMatchObject({ data: [{ email: '2' }] });
  });

  it('orders from oldest to newest too', async () => {
    const first = await paginate(users(), { limit: 4 }, 'createdAt', 'ASC');
    const cursor = first.meta.nextCursor ?? '';
    const next = await paginate(
      users(),
      { limit: 4, cursor },
      'createdAt',
      'ASC',
    );

    expect(first.items[0]?.email).toBe('filtered out');
    expect(next.items.map(({ email }) => email)).toEqual(['2', '1']);
  });

  it('refuses queries that would lose rows', async () => {
    const families = database
      .getRepository(RefreshTokenFamily)
      .createQueryBuilder('family');

    await expect(paginate(families, { limit: 1 }, 'revokedAt')).rejects.toThrow(
      'NOT NULL',
    );
    await expect(
      paginate(
        users().leftJoin(RefreshTokenFamily, 'f', 'f.userId = user.id'),
        { limit: 1 },
        'createdAt',
      ),
    ).rejects.toThrow('joins');
    // It doesn't say what it reads from.
    const nothing =
      database.createQueryBuilder() as unknown as SelectQueryBuilder<User>;
    await expect(paginate(nothing, { limit: 1 }, 'createdAt')).rejects.toThrow(
      'a single id',
    );
  });

  it('does not blame the cursor for another failure', async () => {
    const failure = new Error('connection lost');
    const first = await paginate(users(), { limit: 1 }, 'createdAt');
    const cursor = first.meta.nextCursor ?? '';
    for (const page of [{ limit: 1 }, { limit: 1, cursor }]) {
      const query = vi
        .spyOn(SelectQueryBuilder.prototype, 'getRawAndEntities')
        .mockRejectedValueOnce(failure);
      await expect(paginate(users(), page, 'createdAt')).rejects.toBe(failure);
      query.mockRestore();
    }
  });

  it('documents the page and the errors it really answers', async () => {
    const docs = await request(app.getHttpServer()).get('/docs-json');
    const badCursor = { value: 'yesterday', id: 'x' };
    const answers = [
      await list({ limit: 101 }),
      await list({ cursor: 'x' }),
      await list({ cursor: encodeCursor('createdAt DESC', badCursor) }),
    ];

    const route = ['paths', '/api/v1/probe', 'get'];
    const content = ['content', 'application/json'];
    expect(docs.body).toHaveProperty(
      [...route, 'responses', '200', ...content, 'schema', 'properties'],
      expect.objectContaining({
        data: {
          type: 'array',
          items: { $ref: '#/components/schemas/UserResponseDto' },
        },
        meta: { $ref: '#/components/schemas/PageMeta' },
      }),
    );
    expect(docs.body).not.toHaveProperty([...route, 'x-paginated']);
    for (const { status, body } of answers) {
      expect(status).toBe(400);
      expect(docs.body).toHaveProperty(
        [...route, 'responses', '400', ...content, 'examples'],
        expect.toSatisfy((examples: Record<string, { value: unknown }>) =>
          Object.values(examples).some(
            ({ value }) => JSON.stringify(value) === JSON.stringify(body),
          ),
        ),
      );
    }
  });

  it.each([{ limit: 0 }, { limit: 'x' }, { limit: 1.5 }, { page: 2 }])(
    'rejects %o',
    async (query) => {
      const { body } = await list(query);

      expect(body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
    },
  );
});
