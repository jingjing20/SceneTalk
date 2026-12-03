import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AuthService } from './auth.service';
import { hashPassword } from './password.util';

describe('AuthService', () => {
  const jwtService = new JwtService({ secret: 'test-secret-key-at-least-32-characters' });

  it('issues a verifiable JWT for valid credentials', async () => {
    const passwordHash = hashPassword('secret-123');
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: '11111111-1111-1111-1111-111111111111',
          email: 'owner@scenetalk.local',
          passwordHash,
        }),
      },
    } as unknown as PrismaService;

    const service = new AuthService(prisma, jwtService);
    const result = await service.login('OWNER@scenetalk.local', 'secret-123');

    expect(result.user).toEqual({
      userId: '11111111-1111-1111-1111-111111111111',
      email: 'owner@scenetalk.local',
    });

    const verified = await service.verifyToken(result.accessToken);
    expect(verified).toEqual(result.user);
  });

  it('rejects wrong password with UnauthorizedException', async () => {
    const passwordHash = hashPassword('secret-123');
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: '11111111-1111-1111-1111-111111111111',
          email: 'owner@scenetalk.local',
          passwordHash,
        }),
      },
    } as unknown as PrismaService;

    const service = new AuthService(prisma, jwtService);
    await expect(service.login('owner@scenetalk.local', 'wrong')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
