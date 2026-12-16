import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { shutdownLangfuse } from './langfuse';

@Injectable()
export class LangfuseLifecycleService implements OnApplicationShutdown {
  async onApplicationShutdown(): Promise<void> {
    await shutdownLangfuse();
  }
}
