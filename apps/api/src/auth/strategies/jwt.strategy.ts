import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../database/prisma.service';
import { AuthenticatedUser, JwtAccessPayload } from '../interfaces/jwt-payload.interface';
import { ACCOUNT_BLOCK_MESSAGES, getAccountBlockReason } from '../account-status';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('jwt.accessSecret') || 'nlams_default_access_secret_dev_only',
    });
  }

  async validate(payload: JwtAccessPayload): Promise<AuthenticatedUser> {
    if (payload.tokenType !== 'access') {
      throw new UnauthorizedException('Invalid token type');
    }

    // Resolve user from database to verify active status and avoid stale role authorization
    const user = await this.prisma.user.findUnique({
      where: { id: payload.userId || payload.sub },
      select: {
        id: true,
        email: true,
        fullName: true,
        accountType: true,
        role: true,
        designation: true,
        organizationId: true,
        avatarUrl: true,
        isActive: true,
        organization: { select: { status: true } },
      },
    });

    if (!user) {
      throw new UnauthorizedException('User does not exist');
    }

    // Same rule as login/refresh: a deactivated user, or a user whose
    // organisation is pending/suspended/rejected, loses access immediately,
    // even while holding an unexpired access token.
    const blockReason = getAccountBlockReason(user, user.organization);
    if (blockReason) {
      throw new UnauthorizedException(
        blockReason === 'USER_INACTIVE' ? 'User account is deactivated' : ACCOUNT_BLOCK_MESSAGES[blockReason],
      );
    }

    const { organization: _organization, ...authenticatedUser } = user;
    return authenticatedUser;
  }
}
