import { TokenService } from '@nestjs/authentication';
import { INestApplication, Logger } from '@nestjs/common';
import { StorageDisk } from '@nestjs/storage';
import { Test } from '@nestjs/testing';
import request, { Response } from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { Attachment } from '../src/attachments/attachment.entity.js';
import { SuccessEnvelope } from '../src/common/envelope/envelope.js';
import { configureApp } from '../src/configure-app.js';
import { User } from '../src/users/user.entity.js';

const MAX_SIZE = 5 * 1024 * 1024;
const PDF = Buffer.from('%PDF-1.7 a receipt of the supermarket');
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), PDF]);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  PDF,
]);
const pdfOf = (size: number): Buffer =>
  Buffer.concat([PDF, Buffer.alloc(size - PDF.length)]);

interface Item {
  id: string;
  attachment: { name: string; contentType: string; size: number } | null;
}

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- a cast with a check
const dataOf = <T = Item>({ body }: Response): T => {
  const { data } = body as SuccessEnvelope<T>;
  if (!data) throw new Error(`No data: ${JSON.stringify(body)}`);
  return data;
};

describe('Attachments (e2e)', () => {
  let app: INestApplication<App>;
  let disk: StorageDisk;
  let anaToken: string;
  let luisToken: string;

  const send = (
    method: 'get' | 'post' | 'delete',
    path: string,
    body?: object,
    token = anaToken,
  ): Promise<Response> =>
    request(app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  const upload = (
    path: string,
    content: Buffer,
    name = 'recibo.pdf',
    token = anaToken,
  ): Promise<Response> =>
    request(app.getHttpServer())
      .put(`/api/v1${path}/attachment`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', content, name);

  const signUp = async (name: string): Promise<string> => {
    const user = await app
      .get(DataSource)
      .getRepository(User)
      .save({ name, email: `${name}@example.com`, passwordHash: '-' });
    return (await app.get(TokenService).issue(user.id)).accessToken;
  };

  const storedFiles = async (): Promise<number> =>
    (await disk.list()).entries.length;

  const addExpense = async (): Promise<string> => {
    const body = { type: 'expense', amount: '25.50', date: '2026-01-15' };
    return `/transactions/${dataOf(await send('post', '/transactions', body)).id}`;
  };

  const addPayment = async (): Promise<[loan: string, payment: string]> => {
    const created = await send('post', '/loans', {
      direction: 'borrowed',
      person: { firstName: 'Rosa', lastName: 'Pérez' },
      amount: '500',
      installmentAmount: '50',
      frequency: 'monthly',
      date: '2026-01-10',
      firstPaymentDate: '2026-01-31',
    });
    const loan = `/loans/${dataOf(created).id}`;
    const payment = await send('post', `${loan}/movements`, {
      type: 'payment',
      amount: '50',
      date: '2026-01-31',
    });
    expect(dataOf(payment).attachment).toBeNull();
    return [loan, `${loan}/movements/${dataOf(payment).id}`];
  };

  const addCreditPayment = async (): Promise<
    [credit: string, payment: string]
  > => {
    const created = await send('post', '/bank-credits', {
      bankId: 'banco-agricola',
      amount: '500',
      interestRate: '12',
      term: 12,
      date: '2026-01-10',
      firstPaymentDate: '2026-02-10',
    });
    const credit = `/bank-credits/${dataOf(created).id}`;
    const body = { amount: '50', date: '2026-02-10' };
    const payment = await send('post', `${credit}/payments`, body);
    expect(dataOf(payment).attachment).toBeNull();
    return [credit, `${credit}/payments/${dataOf(payment).id}`];
  };

  const addCardPayment = async (): Promise<[card: string, payment: string]> => {
    const created = await send('post', '/credit-cards', {
      bankId: 'banco-agricola',
      name: 'Visa Oro',
      creditLimit: '500',
      interestRate: '36',
      closingDay: 5,
      paymentDay: 25,
      date: '2026-01-05',
    });
    const card = `/credit-cards/${dataOf(created).id}`;
    const body = { type: 'other', amount: '50', date: '2026-02-10' };
    const payment = await send('post', `${card}/payments`, body);
    expect(dataOf(payment).attachment).toBeNull();
    return [card, `${card}/payments/${dataOf(payment).id}`];
  };

  const addFinancingPayment = async (): Promise<
    [financing: string, payment: string]
  > => {
    const [card] = await addCardPayment();
    const created = await send('post', '/extra-financings', {
      creditCardId: card.replace('/credit-cards/', ''),
      amount: '500',
      interestRate: '12',
      term: 12,
      date: '2026-01-10',
    });
    const financing = `/extra-financings/${dataOf(created).id}`;
    const body = { amount: '50', date: '2026-02-10' };
    const payment = await send('post', `${financing}/payments`, body);
    return [financing, `${financing}/payments/${dataOf(payment).id}`];
  };

  const addPawnPayment = async (): Promise<[pawn: string, payment: string]> => {
    const created = await send('post', '/pawns', {
      item: 'Laptop',
      amount: '200',
      date: '2026-01-10',
      dueDate: '2999-01-10',
    });
    const pawn = `/pawns/${dataOf(created).id}`;
    const body = { amount: '50', date: '2026-02-10' };
    const payment = await send('post', `${pawn}/payments`, body);
    expect(dataOf(payment).attachment).toBeNull();
    return [pawn, `${pawn}/payments/${dataOf(payment).id}`];
  };

  const addSavingsMovement = async (): Promise<
    [account: string, movement: string]
  > => {
    const created = await send('post', '/savings-accounts', {
      bankId: 'banco-agricola',
      name: 'Ahorro',
      date: '2026-01-10',
    });
    const account = `/savings-accounts/${dataOf(created).id}`;
    const body = { type: 'deposit', amount: '50', date: '2026-02-10' };
    const movement = await send('post', `${account}/movements`, body);
    expect(dataOf(movement).attachment).toBeNull();
    return [account, `${account}/movements/${dataOf(movement).id}`];
  };

  const clean = async (): Promise<void> => {
    await app.get(DataSource).getRepository(User).deleteAll();
    await app.get(DataSource).getRepository(Attachment).deleteAll();
    for await (const { key } of disk.listAll()) await disk.delete(key);
  };

  // A new app each time, because the limit is 5 requests per minute and route.
  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    disk = app.get(StorageDisk);
    await clean();
    anaToken = await signUp('ana');
    luisToken = await signUp('luis');
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await clean();
    await app.close();
  });

  it('attaches, shows, downloads, replaces and removes a receipt', async () => {
    const expense = await addExpense();
    expect(dataOf(await send('get', expense)).attachment).toBeNull();

    const saved = await upload(expense, PDF, 'recibo año.pdf');
    expect(saved.status).toBe(200);
    const attachment = {
      name: 'recibo año.pdf',
      contentType: 'application/pdf',
      size: PDF.length,
      createdAt: expect.any(String) as string,
    };
    expect(dataOf<object>(saved)).toEqual(attachment);
    expect(dataOf(await send('get', expense)).attachment).toEqual(attachment);
    const [listed] = dataOf<Item[]>(await send('get', '/transactions'));
    expect(listed?.attachment).toEqual(attachment);

    const file = await send('get', `${expense}/attachment`);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(file.headers['cache-control']).toBe('private');
    expect(file.headers['content-disposition']).toContain(
      "filename*=UTF-8''recibo%20a%C3%B1o.pdf",
    );
    expect(file.body).toEqual(PDF);

    await upload(expense, PNG, 'foto.png');
    expect((await send('get', `${expense}/attachment`)).body).toEqual(PNG);
    expect(await storedFiles()).toBe(1);

    const removed = await send('delete', `${expense}/attachment`);
    expect(removed.status).toBe(200);
    expect(await storedFiles()).toBe(0);
    expect((await send('get', `${expense}/attachment`)).status).toBe(404);
    expect((await send('delete', `${expense}/attachment`)).status).toBe(404);
    expect(dataOf(await send('get', expense)).attachment).toBeNull();
  });

  it('does the same for a loan payment', async () => {
    const [loan, payment] = await addPayment();

    const saved = await upload(payment, JPEG, 'foto.jpeg');
    expect(saved.status).toBe(200);
    const [listed] = dataOf<Item[]>(await send('get', `${loan}/movements`));
    expect(listed?.attachment).toMatchObject({
      name: 'foto.jpeg',
      contentType: 'image/jpeg',
    });
    expect((await send('get', `${payment}/attachment`)).body).toEqual(JPEG);

    expect((await send('delete', `${payment}/attachment`)).status).toBe(200);
    expect(await storedFiles()).toBe(0);
  });

  it.each([
    ['bank credit', () => addCreditPayment()],
    ['credit card', () => addCardPayment()],
    ['extra financing', () => addFinancingPayment()],
    ['pawn', () => addPawnPayment()],
    ['savings account', () => addSavingsMovement()],
  ])('does the same for a payment or movement of a %s', async (_, add) => {
    const [credit, payment] = await add();

    expect((await upload(payment, JPEG, 'foto.jpeg')).status).toBe(200);
    const list = payment.slice(0, payment.lastIndexOf('/'));
    const [listed] = dataOf<Item[]>(await send('get', list));
    expect(listed?.attachment).toMatchObject({ name: 'foto.jpeg' });
    expect((await send('get', `${payment}/attachment`)).body).toEqual(JPEG);
    expect((await send('delete', `${payment}/attachment`)).status).toBe(200);
    expect(await storedFiles()).toBe(0);

    await upload(payment, PDF);
    await send('delete', credit);
    expect(await storedFiles()).toBe(0);
  });

  it('deletes the files along with what they belong to', async () => {
    const expense = await addExpense();
    const [loan, payment] = await addPayment();
    const [, otherPayment] = await addPayment();
    for (const path of [expense, payment, otherPayment]) {
      expect((await upload(path, PDF)).status).toBe(200);
    }
    expect(await storedFiles()).toBe(3);

    await send('delete', expense);
    expect(await storedFiles()).toBe(2);
    await send('delete', otherPayment);
    expect(await storedFiles()).toBe(1);
    // The payment goes by a cascade.
    await send('delete', loan);
    expect(await storedFiles()).toBe(0);
    expect(await app.get(DataSource).getRepository(Attachment).count()).toBe(0);
  });

  it('tries again to delete a file after the storage fails', async () => {
    const [first, second] = [await addExpense(), await addExpense()];
    await upload(first, PDF);
    vi.spyOn(disk, 'delete').mockRejectedValueOnce(new Error('storage down'));

    expect((await send('delete', first)).status).toBe(200);
    expect(await storedFiles()).toBe(1);
    await send('delete', second);
    expect(await storedFiles()).toBe(0);
  });

  it('says what was wrong even if the unused file stays', async () => {
    vi.spyOn(disk, 'delete').mockRejectedValueOnce(new Error('storage down'));
    const log = vi.spyOn(Logger.prototype, 'error').mockReturnValue();

    const unknown = '/transactions/019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47';
    expect((await upload(unknown, PDF)).status).toBe(404);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('Could not delete the unused file'),
      new Error('storage down'),
    );
  });

  it('accepts 5 MB and rejects more, other types and no file', async () => {
    const expense = await addExpense();

    expect((await upload(expense, pdfOf(MAX_SIZE))).status).toBe(200);
    const tooLarge = await upload(expense, pdfOf(MAX_SIZE + 1));
    expect(tooLarge.body).toMatchObject({
      statusCode: 413,
      message: 'File too large',
      error: { code: 'PAYLOAD_TOO_LARGE' },
    });
    const html = await upload(expense, Buffer.from('<html></html>'), 'a.pdf');
    expect(html.body).toMatchObject({
      statusCode: 415,
      message:
        'File type not allowed. Allowed types: application/pdf, image/jpeg, image/png',
      error: { code: 'UNSUPPORTED_MEDIA_TYPE' },
    });
    const empty = await request(app.getHttpServer())
      .put(`/api/v1${expense}/attachment`)
      .set('Authorization', `Bearer ${anaToken}`);
    expect(empty.body).toMatchObject({
      statusCode: 400,
      message: 'File is required',
    });
    // The good one is still there.
    expect(dataOf(await send('get', expense)).attachment?.size).toBe(MAX_SIZE);
    expect(await storedFiles()).toBe(1);
  });

  it("hides and protects someone else's receipts", async () => {
    const expense = await addExpense();
    const [, payment] = await addPayment();
    const [, creditPayment] = await addCreditPayment();
    const [, cardPayment] = await addCardPayment();
    const [, pawnPayment] = await addPawnPayment();
    const [, savingsMovement] = await addSavingsMovement();
    const paths = [
      expense,
      payment,
      creditPayment,
      cardPayment,
      pawnPayment,
      savingsMovement,
    ];
    for (const path of paths) {
      await upload(path, PDF);
      const answers = [
        await upload(path, PNG, 'foto.png', luisToken),
        await send('get', `${path}/attachment`, undefined, luisToken),
        await send('delete', `${path}/attachment`, undefined, luisToken),
      ];
      expect(answers.map(({ status }) => status)).toEqual([404, 404, 404]);
      expect((await send('get', `${path}/attachment`)).body).toEqual(PDF);
    }
    // What Luis sent wasn't kept.
    expect(await storedFiles()).toBe(6);
  });

  it('adds a receipt to an old record, but keeps the one it has', async () => {
    const expense = await addExpense();
    const [loan, payment] = await addPayment();
    const [credit, creditPayment] = await addCreditPayment();
    const [, cardPayment] = await addCardPayment();
    const [pawn, pawnPayment] = await addPawnPayment();
    const [, savingsMovement] = await addSavingsMovement();
    for (const table of [
      'transactions',
      'loan_movements',
      'bank_credit_payments',
      'credit_card_payments',
      'pawn_payments',
      'savings_movements',
    ]) {
      await app
        .get(DataSource)
        .query(
          `UPDATE "${table}" SET "created_at" = now() - INTERVAL '3 months'`,
        );
    }
    const docs = await request(app.getHttpServer()).get('/docs-json');
    const locked = JSON.stringify({
      success: false,
      statusCode: 409,
      message: 'Records older than 3 months cannot be changed or deleted',
      data: null,
      meta: null,
      error: { code: 'RECORD_LOCKED', details: [] },
    });
    expect(JSON.stringify(docs.body)).toContain(locked);

    // A payment of a debt that is still owed isn't locked.
    for (const path of [payment, creditPayment, pawnPayment]) {
      await upload(path, PDF);
      expect((await upload(path, PNG, 'foto.png')).status).toBe(200);
    }
    await send('post', `${loan}/payoff`, { date: '2026-01-31' });
    await send('post', `${credit}/payoff`, { date: '2026-02-10' });
    await send('post', `${pawn}/redeem`, { date: '2026-02-10' });
    for (const path of [expense, cardPayment, savingsMovement]) {
      expect((await upload(path, PNG, 'foto.png')).status).toBe(200);
    }

    const paths = [
      expense,
      payment,
      creditPayment,
      cardPayment,
      pawnPayment,
      savingsMovement,
    ];
    for (const path of paths) {
      const answers = [
        await upload(path, PDF),
        await send('delete', `${path}/attachment`),
      ];
      for (const { body } of answers) expect(JSON.stringify(body)).toBe(locked);
      expect((await send('get', `${path}/attachment`)).body).toEqual(PNG);
    }
    expect(await storedFiles()).toBe(6);
  });

  it('keeps one receipt when two arrive at once', async () => {
    const expense = await addExpense();

    const answers = await Promise.all([
      upload(expense, PDF),
      upload(expense, PNG, 'foto.png'),
    ]);

    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    expect((await send('get', `${expense}/attachment`)).status).toBe(200);
    expect(await storedFiles()).toBe(1);
  });
});
