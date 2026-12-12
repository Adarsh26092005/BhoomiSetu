import { SetMetadata } from '@nestjs/common';

export const CITIZEN_ROUTE_KEY = 'citizenRoute';

/**
 * Opens a route (or a whole controller) to citizen / landowner accounts.
 *
 * Citizens are denied by default everywhere else — including the many government endpoints that
 * only rely on jurisdiction scoping and carry no `@Roles()` — see CitizenAccessGuard. Only add this
 * to a route whose service enforces the citizen's own-record checks.
 */
export const CitizenRoute = () => SetMetadata(CITIZEN_ROUTE_KEY, true);
