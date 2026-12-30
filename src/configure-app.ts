import {
  HttpStatus,
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import { errorEnvelope } from './common/envelope/envelope.js';
import { documentEnvelope } from './common/envelope/envelope.openapi.js';
import { EnvironmentVariables, NodeEnv } from './config/env.validation.js';

/** Global HTTP setup, shared by `main.ts` and the e2e tests. */
export function configureApp(app: INestApplication): void {
  const config =
    app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);

  app.use(helmet());
  app.enableCors({ origin: config.get('CORS_ORIGINS', { infer: true }) });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableShutdownHooks();

  if (config.get('NODE_ENV', { infer: true }) !== NodeEnv.Production) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Save Cash API')
        .setDescription(
          'Gestión de gastos e ingresos y proyecciones de ahorro e inversión',
        )
        .setVersion('1')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('docs', app, documentEnvelope(document));
  }

  // Nest answers unknown paths only under the prefix. Last, so /docs works.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (/^\/api(\/|$)/i.test(req.path)) {
      next();
      return;
    }
    res
      .status(HttpStatus.NOT_FOUND)
      .json(
        errorEnvelope(
          HttpStatus.NOT_FOUND,
          `Cannot ${req.method} ${req.originalUrl}`,
        ),
      );
  });
}
