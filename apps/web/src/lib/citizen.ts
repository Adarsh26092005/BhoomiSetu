import type { AccountType, UserRole } from '@/types'

/** A citizen / landowner account (mirrors the API's isCitizenUser: role OR account type). */
export function isCitizenAccount(user: { role?: UserRole | string; accountType?: AccountType | string } | null | undefined): boolean {
    return !!user && (user.role === 'CITIZEN' || user.accountType === 'CITIZEN')
}
