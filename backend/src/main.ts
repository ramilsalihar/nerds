import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { russianValidationException } from './common/validation-messages.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Render puts one proxy in front of the app; trust it so req.ip is the
  // client's address (used for rate limiting).
  app.set('trust proxy', 1);
  const allowedOrigin = process.env.CORS_ORIGIN;
  app.enableCors(allowedOrigin ? { origin: allowedOrigin } : undefined);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, exceptionFactory: russianValidationException }));
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
