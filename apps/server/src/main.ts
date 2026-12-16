import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { getEnv } from './config/env';
import { ApiExceptionFilter } from './infra/http/api-exception.filter';
import { createRequestLoggingMiddleware } from './infra/http/request-logging.middleware';
import { initLangfuse } from './infra/observability/langfuse';

async function bootstrap(): Promise<void> {
  const env = getEnv();
  initLangfuse(env);
  const logger = new Logger('Bootstrap');

  if (env.APP_ROLE === 'worker') {
    const workerApp = await NestFactory.createApplicationContext(AppModule.forRoot('worker'));
    workerApp.enableShutdownHooks();
    logger.log('SceneTalk server started in worker-only mode');
    return;
  }

  const app = await NestFactory.create(AppModule.forRoot(env.APP_ROLE));
  app.enableShutdownHooks();
  app.use(createRequestLoggingMiddleware());
  app.setGlobalPrefix('api/v1');
  app.enableCors();
  app.useGlobalFilters(new ApiExceptionFilter());

  await app.listen(env.PORT);
  logger.log(`SceneTalk server (${env.APP_ROLE}) listening on port ${env.PORT} (/api/v1)`);
}

bootstrap().catch((error: unknown) => {
  console.error('Failed to start SceneTalk server', error);
  process.exit(1);
});
