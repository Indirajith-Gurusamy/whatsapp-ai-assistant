'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { getHomePathForRole } from '@/lib/role-routes';

/**
 * The public careers site stays open for anonymous applicants, but signed-in
 * users outside the administrator role are sent back to their own workspace.
 */
export default function CareersLayout({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const { user, isLoading } = useAuth();
    const isAdminUser = user?.role === 'ADMIN';

    useEffect(() => {
        if (isLoading || !user || isAdminUser) return;
        router.replace(getHomePathForRole(user.role));
    }, [isLoading, user, isAdminUser, router]);

    if (isLoading || (user && !isAdminUser)) return null;

    return <>{children}</>;
}
