import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccountType, UserRole } from '@prisma/client';
import { CitizenRoute } from '../decorators/citizen-route.decorator';
import { CitizenAccessGuard, isCitizenUser } from './citizen-access.guard';

class OpenController {
  @CitizenRoute()
  open() {}
  closed() {}
}

@CitizenRoute()
class WholeController {
  any() {}
}

function ctx(user: unknown, handler: () => void, cls: new () => unknown): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => cls,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('CitizenAccessGuard (deny-by-default for citizen accounts)', () => {
  const guard = new CitizenAccessGuard(new Reflector());
  const citizen = { role: UserRole.CITIZEN, accountType: AccountType.CITIZEN };
  const officer = { role: UserRole.REVENUE_OFFICER, accountType: AccountType.GOVERNMENT_OFFICER };

  it('does not affect government users on any route', () => {
    expect(guard.canActivate(ctx(officer, OpenController.prototype.closed, OpenController))).toBe(true);
    expect(guard.canActivate(ctx(officer, OpenController.prototype.open, OpenController))).toBe(true);
  });

  it('passes public requests that carry no user', () => {
    expect(guard.canActivate(ctx(undefined, OpenController.prototype.closed, OpenController))).toBe(true);
  });

  it('refuses a citizen on a route that is not marked @CitizenRoute()', () => {
    expect(() => guard.canActivate(ctx(citizen, OpenController.prototype.closed, OpenController))).toThrow(
      ForbiddenException,
    );
  });

  it('allows a citizen on a marked route or a marked controller', () => {
    expect(guard.canActivate(ctx(citizen, OpenController.prototype.open, OpenController))).toBe(true);
    expect(guard.canActivate(ctx(citizen, WholeController.prototype.any, WholeController))).toBe(true);
  });

  it('treats a mismatched role/account type as a citizen (defence in depth)', () => {
    const roleOnly = { role: UserRole.CITIZEN, accountType: AccountType.GOVERNMENT_OFFICER };
    const typeOnly = { role: UserRole.VIEWER, accountType: AccountType.CITIZEN };
    expect(isCitizenUser(roleOnly)).toBe(true);
    expect(isCitizenUser(typeOnly)).toBe(true);
    expect(() => guard.canActivate(ctx(typeOnly, OpenController.prototype.closed, OpenController))).toThrow(
      ForbiddenException,
    );
  });
});
