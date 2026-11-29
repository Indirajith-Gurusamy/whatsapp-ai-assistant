"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { DashboardLayout } from "./DashboardLayout";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { ForcePasswordChangeModal } from "@/components/auth/ForcePasswordChangeModal";
import { isPublicAuthRoute } from "@/lib/auth-storage";
import { canAccessPath, getDefaultPostLoginPath } from "@/lib/role-routes";

interface AuthLayoutWrapperProps {
    children: React.ReactNode;
}

function AuthLayoutContent({ children }: AuthLayoutWrapperProps) {
    const pathname = usePathname();
    const router = useRouter();
    const { user, mustChangePassword, isAuthenticated, isLoading } = useAuth();

    const isAuthPage = isPublicAuthRoute(pathname);
    const hasRoleAccess = canAccessPath(user?.role, pathname);

    useEffect(() => {
        if (isLoading) return;
        if (!isAuthenticated && !isAuthPage) {
            router.replace("/login");
        }
    }, [isAuthenticated, isLoading, isAuthPage, router]);

    useEffect(() => {
        if (isLoading || !isAuthenticated || isAuthPage || hasRoleAccess) return;
        router.replace(getDefaultPostLoginPath(user?.role));
    }, [isAuthenticated, isLoading, isAuthPage, hasRoleAccess, router, user?.role]);

    if (!isLoading && !isAuthenticated && !isAuthPage) {
        return null;
    }

    if (!isLoading && isAuthenticated && !isAuthPage && !hasRoleAccess) {
        return null;
    }

    return (
        <>
            <ProtectedRoute>
                {isAuthPage ? (
                    <>{children}</>
                ) : (
                    <DashboardLayout>{children}</DashboardLayout>
                )}
            </ProtectedRoute>
            {isAuthenticated && mustChangePassword && !isAuthPage && (
                <ForcePasswordChangeModal open={true} />
            )}
        </>
    );
}

export function AuthLayoutWrapper({ children }: AuthLayoutWrapperProps) {
    return (
        <AuthProvider>
            <AuthLayoutContent>{children}</AuthLayoutContent>
        </AuthProvider>
    );
}
