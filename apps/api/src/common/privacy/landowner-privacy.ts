import { AccountType, UserRole } from '@prisma/client';

/**
 * Landowner and household personal details (names, relationships, bank
 * references, free-text remarks about them).
 *
 * Implementing agencies (PIA) must never receive them: the agency is the
 * acquiring party, not a land-record authority. Which GOVERNMENT roles may see
 * them is policy question Q-12; until it is answered, government officers keep
 * their current, jurisdiction-scoped access.
 */
export function canViewLandownerIdentity(actor: { accountType?: AccountType | string; role: UserRole | string }): boolean {
  return actor.accountType !== AccountType.PIA_USER && actor.role !== UserRole.PROJECT_IMPLEMENTING_AGENCY;
}

/** Neutral label shown instead of a name, e.g. "Landowner 2". */
export function maskedOwnerLabel(index: number): string {
  return `Landowner ${index + 1}`;
}
