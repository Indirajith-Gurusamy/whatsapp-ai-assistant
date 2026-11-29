/** Role-based navigation boundaries used by the app shell and post-login redirects. */
export type AppRole = 'USER' | 'LOAN_AGENT' | 'HR' | 'MANAGER' | 'ADMIN';

const ALL_ROLES: AppRole[] = ['USER', 'LOAN_AGENT', 'HR', 'MANAGER', 'ADMIN'];
const ADMIN_ONLY: AppRole[] = ['ADMIN'];
const STANDARD_ROLES: AppRole[] = ['USER', 'MANAGER', 'ADMIN'];
const RECRUITMENT_ROLES: AppRole[] = ['HR', 'MANAGER', 'ADMIN'];
const LOAN_ROLES: AppRole[] = ['LOAN_AGENT', 'MANAGER', 'ADMIN'];
const USER_MANAGEMENT_ROLES: AppRole[] = ['MANAGER', 'ADMIN'];

function toAppRole(role: string | null | undefined): AppRole | null {
    const value = String(role ?? '').toUpperCase();
    return ALL_ROLES.includes(value as AppRole) ? (value as AppRole) : null;
}

export function getDefaultPostLoginPath(role: string | null | undefined): string {
    switch (toAppRole(role)) {
        case 'ADMIN':
        case 'MANAGER':
            return '/conversations';
        case 'HR':
            return '/admin/jobs';
        case 'LOAN_AGENT':
            return '/loans';
        default:
            return '/dashboard';
    }
}

export function getHomePathForRole(role: string | null | undefined): string {
    return getDefaultPostLoginPath(role);
}

/**
 * Roles allowed to open a route. `null` means the route is unrestricted for
 * authenticated users (for example the profile page).
 */
export function getAllowedRolesForPath(pathname: string | null | undefined): AppRole[] | null {
    if (!pathname) return null;

    const path = pathname.replace(/\/+$/, '') || '/';

    if (path === '/' || path === '/profile' || path === '/settings/sessions') return null;

    // App-level configuration is administrator-only.
    if (path === '/settings' || path.startsWith('/settings/')) return ADMIN_ONLY;
    if (path === '/careers' || path.startsWith('/careers/')) return ADMIN_ONLY;
    if (path === '/admin/panel') return ADMIN_ONLY;

    if (path === '/loans' || path.startsWith('/loans/')) return LOAN_ROLES;

    if (path === '/admin/users' || path.startsWith('/admin/users/')) return USER_MANAGEMENT_ROLES;

    if (
        path === '/admin/jobs' ||
        path.startsWith('/admin/jobs/') ||
        path === '/admin/clients' ||
        path.startsWith('/admin/clients/') ||
        path === '/admin/candidates' ||
        path.startsWith('/admin/candidates/') ||
        path === '/admin/activities' ||
        path.startsWith('/admin/activities/')
    ) {
        return RECRUITMENT_ROLES;
    }
    if (path.startsWith('/admin/')) return ADMIN_ONLY;

    if (
        path === '/dashboard' ||
        path === '/conversations' ||
        path.startsWith('/conversations/') ||
        path === '/customers' ||
        path.startsWith('/customers/') ||
        path === '/messages' ||
        path === '/tasks' ||
        path === '/analytics'
    ) {
        return STANDARD_ROLES;
    }

    return null;
}

export function canAccessPath(role: string | null | undefined, pathname: string | null | undefined): boolean {
    const currentRole = toAppRole(role);
    if (!currentRole) return false;
    const allowed = getAllowedRolesForPath(pathname);
    return allowed === null || allowed.includes(currentRole);
}
