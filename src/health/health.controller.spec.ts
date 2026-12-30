import { ServiceUnavailableException } from '@nestjs/common';
import { TerminusModule, TypeOrmHealthIndicator } from '@nestjs/terminus';
import { Test } from '@nestjs/testing';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  const withTimeout = vi.fn();
  const pingCheck = vi.fn(() => ({ withTimeout }));
  let controller: HealthController;

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      imports: [TerminusModule.forRoot({ logger: false })],
      controllers: [HealthController],
    })
      .overrideProvider(TypeOrmHealthIndicator)
      .useValue({ pingCheck })
      .compile();

    controller = await moduleRef.resolve(HealthController);
  });

  it('is ready when the database answers', async () => {
    withTimeout.mockResolvedValue({ database: { status: 'up' } });

    await expect(controller.ready()).resolves.toMatchObject({ status: 'ok' });
  });

  it('answers 503 when the database is down', async () => {
    withTimeout.mockResolvedValue({ database: { status: 'down' } });

    await expect(controller.ready()).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('stays live without checking the database', async () => {
    await expect(controller.live()).resolves.toMatchObject({ status: 'ok' });
    expect(pingCheck).not.toHaveBeenCalled();
  });
});
