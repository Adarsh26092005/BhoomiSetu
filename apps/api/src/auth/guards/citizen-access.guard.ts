import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccountType, UserRole } from '@prisma/client';
import { CITIZEN_ROUTE_KEY } from '../decorators/citizen-route.decorator';
import { AuthenticatedUser } from '../interfaces/jwt-payload.interface';

/** A citizen / landowner account, identified by either its role or its account type. */
export function isCitizenUser(user: Pick<AuthenticatedUser, 'role' | 'accountType'>): boolean {
  return user.role === UserRole.CITIZEN || user.accountType === AccountType.CITIZEN;
}

/**
 * Deny-by-default boundary between citizen accounts and the government system.
 *
 * Runs after JwtAuthGuard. Government users are unaffected. A citizen may only reach routes marked
 * `@CitizenRoute()`; every other authenticated route (projects, parcels, users, workflow, …)
 * answers 403, whether or not it declares `@Roles()`. Public routes have no user and pass.
 */
@Injectable()
export class CitizenAccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUser | undefined;
    if (!user || !isCitizenUser(user)) return true;

    const allowed = this.reflector.getAllAndOverride<boolean>(CITIZEN_ROUTE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (allowed) return true;

    throw new ForbiddenException('Access denied: this resource is not available to citizen accounts');
  }
}
