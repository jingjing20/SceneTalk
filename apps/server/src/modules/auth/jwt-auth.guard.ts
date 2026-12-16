import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { setTraceContext } from '../../infra/observability/langfuse';
import { AuthService, AuthUser } from './auth.service';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = request.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: 'MISSING_TOKEN',
        message: 'Authorization Bearer token is required',
      });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    request.user = await this.authService.verifyToken(token);
    setTraceContext({ userId: request.user.userId });
    return true;
  }
}
