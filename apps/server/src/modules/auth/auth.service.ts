import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { verifyPassword } from './password.util';

export interface AuthUser {
  userId: string;
  email: string;
}

export interface LoginResult {
  accessToken: string;
  user: AuthUser;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(email: string, password: string): Promise<LoginResult> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      this.logger.warn(`Login failed: reason=user_not_found email=${normalizedEmail}`);
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    if (!verifyPassword(password, user.passwordHash)) {
      this.logger.warn(
        `Login failed: reason=invalid_password email=${normalizedEmail} userId=${user.id}`,
      );
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    const payload: AuthUser = { userId: user.id, email: user.email };
    const accessToken = await this.jwtService.signAsync(payload);

    this.logger.log(`Login succeeded: email=${user.email} userId=${user.id}`);
    return { accessToken, user: payload };
  }

  async verifyToken(token: string): Promise<AuthUser> {
    let payload: AuthUser;
    try {
      payload = await this.jwtService.verifyAsync<AuthUser>(token);
    } catch {
      throw new UnauthorizedException({
        code: 'INVALID_TOKEN',
        message: 'Authentication token is invalid or expired',
      });
    }

    if (!payload.userId || !payload.email) {
      throw new UnauthorizedException({
        code: 'INVALID_TOKEN',
        message: 'Authentication token is invalid or expired',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, email: true },
    });

    if (!user) {
      throw new UnauthorizedException({
        code: 'INVALID_TOKEN',
        message: 'Authentication token is invalid or expired',
      });
    }

    return { userId: user.id, email: user.email };
  }
}
