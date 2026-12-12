import { apiClient } from './api-client';
import { useAuthStore } from '@/store/auth.store';
import type { AuthSession, EffectiveJurisdictionScope, LoginPayload } from '@/types';

export const authService = {
  async getMyScope(authToken?: string): Promise<EffectiveJurisdictionScope> {
    return apiClient.get<EffectiveJurisdictionScope>('/jurisdiction/my-scope', { authToken });
  },

  async login(payload: LoginPayload): Promise<AuthSession> {
    if (!payload.email || !payload.password) {
      throw new Error('Email and password are required');
    }

    try {
      const res = await apiClient.post<any>('/auth/login', payload);

      let effectiveScope: EffectiveJurisdictionScope | null = null;
      const isCitizen = res.user?.accountType === 'CITIZEN' || res.user?.role === 'CITIZEN';
      // Citizens have no government jurisdiction scope (that endpoint refuses them).
      if (!isCitizen) {
        try {
          // The new token is passed explicitly; nothing is written to storage
          // until the session is committed to the auth store.
          effectiveScope = await this.getMyScope(res.accessToken);
        } catch (scopeErr) {
          console.warn('Could not retrieve effective jurisdiction scope immediately:', scopeErr);
        }
      }

      return {
        user: {
          id: res.user.id,
          fullName: res.user.fullName,
          email: res.user.email,
          phone: res.user.phone,
          accountType: res.user.accountType,
          role: res.user.role,
          designation: res.user.designation,
          organizationId: res.user.organizationId,
          organization: res.user.organization || {
            id: res.user.organizationId || 'org-default',
            name: effectiveScope?.isStateArea
              ? `${effectiveScope.state} Authority`
              : 'Government Authority',
            type: 'DISTRICT_AUTHORITY',
            state: effectiveScope?.state || null,
          },
          avatarUrl: res.user.avatarUrl,
          effectiveScope,
        },
        tokens: {
          accessToken: res.accessToken,
          refreshToken: res.refreshToken,
          expiresAt: res.expiresIn || new Date(Date.now() + 1000 * 60 * 60).toISOString(),
        },
      };
    } catch (err: any) {
      throw err;
    }
  },

  /** Revokes the server-side refresh session. Local state is cleared by the caller. */
  async logout(): Promise<void> {
    const refreshToken = useAuthStore.getState().session?.tokens?.refreshToken;
    try {
      await apiClient.post('/auth/logout', refreshToken ? { refreshToken } : undefined);
    } catch {
      // Already-expired sessions cannot be revoked server-side; that is fine.
    }
  },

  /** Confirms a restored session is still valid (refreshes or signs out via api-client). */
  async verifySession(): Promise<void> {
    await apiClient.get('/auth/me');
  },
};