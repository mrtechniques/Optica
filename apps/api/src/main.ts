import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { API_PREFIX, DEFAULT_API_PORT } from '@optica/shared';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { StructuredLoggerService } from './common/logger/structured-logger.service';
import { AppConfig } from './config/app.config';

async function bootstrap() {
  const logger = new StructuredLoggerService();
  const app = await NestFactory.create(AppModule, {
    logger,
    bufferLogs: true,
  });

  const configService = app.get(ConfigService);
  const config = configService.get<AppConfig>('app');

  const apiPrefix = config?.apiPrefix ?? API_PREFIX;
  const port = config?.port ?? DEFAULT_API_PORT;
  const corsOrigins = config?.corsOrigins ?? ['http://localhost:3000'];
  const swaggerEnabled = config?.swaggerEnabled ?? true;

  app.setGlobalPrefix(apiPrefix);
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains',
      );
    }
    next();
  });
  app.use(cookieParser());
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });
  app.enableShutdownHooks();

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter(logger));
  app.useGlobalInterceptors(
    new LoggingInterceptor(logger),
    new ResponseInterceptor(),
  );

  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('OPTICA Platform API')
      .setDescription(
        'Multi-tenant Optical Retail and Clinic Management SaaS API',
      )
      .setVersion(config?.appVersion ?? '0.1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
      },
    });
  }

  await app.listen(port);
  logger.log(
    `OPTICA API listening on http://localhost:${port}/${apiPrefix}`,
    'Bootstrap',
  );
  if (swaggerEnabled) {
    logger.log(
      `Swagger documentation available at http://localhost:${port}/api/docs`,
      'Bootstrap',
    );
  }
}

void bootstrap();
