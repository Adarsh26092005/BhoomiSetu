import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthStore } from '@/store/auth.store'
import { ROUTES } from '@/constants/routes'
import { isCitizenAccount } from '@/lib/citizen'

/** Government area (/dashboard): signed-in officers and agencies only. */
export function ProtectedRoute() {
    const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
    const session = useAuthStore((state) => state.session)
    const location = useLocation()

    if (!isAuthenticated || !session) {
        return <Navigate to={ROUTES.login} state={{ from: location }} replace />
    }

    // Citizens have their own area; the server refuses them everything here anyway.
    if (isCitizenAccount(session.user)) {
        return <Navigate to={ROUTES.citizen} replace />
    }

    return <Outlet />
}

/** Citizen area (/citizen): signed-in citizen accounts only. */
export function CitizenProtectedRoute() {
    const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
    const session = useAuthStore((state) => state.session)
    const location = useLocation()

    if (!isAuthenticated || !session) {
        return <Navigate to={ROUTES.loginCitizen} state={{ from: location }} replace />
    }

    if (!isCitizenAccount(session.user)) {
        return <Navigate to={ROUTES.dashboard} replace />
    }

    return <Outlet />
}
