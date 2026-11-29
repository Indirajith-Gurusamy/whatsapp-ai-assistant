"use client";

import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { tokenStorage, User } from "@/lib/api";
import { redirectToLogin, SESSION_EXPIRED_EVENT } from "@/lib/auth-storage";

interface AuthContextType {
    user: User | null;
    isAuthenticated: boolean;
    isLoading: boolean;
    mustChangePassword: boolean;
    login: (user: User, accessToken: string, refreshToken: string, rememberMe?: boolean) => void;
    logout: () => void;
    isAdmin: () => boolean;
    isManager: () => boolean;
    hasHRRole: () => boolean;
    isLoanAgent: () => boolean;
    hasLoanAccess: () => boolean;
    isAdminOrHR: () => boolean;
    isAdminOrManager: () => boolean;
    isRecruitmentManager: () => boolean;
    isLoanManager: () => boolean;
    hasRole: (role: string) => boolean;
    hasAnyRole: (roles: string[]) => boolean;
    clearMustChangePassword: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    // Check for existing token on mount
    useEffect(() => {
        const initAuth = async () => {
            const token = tokenStorage.getAccessToken();

            if (token) {
                // TODO: Optionally validate token with backend
                // For now, we'll just check if it exists
                // In a production app, you'd want to verify the token is still valid
                try {
                    // Decode JWT to get user info (basic implementation)
                    const payload = JSON.parse(atob(token.split('.')[1]));

                    // Check if token is expired
                    if (payload.exp && payload.exp * 1000 < Date.now()) {
                        // Token expired, try to refresh
                        const refreshToken = tokenStorage.getRefreshToken();
                        if (refreshToken) {
                            // TODO: Implement token refresh
                            // For now, just clear tokens
                            tokenStorage.clearTokens();
                            setUser(null);
                        }
                    } else {
                        // Token is valid, set minimal user info from token
                        setUser({
                            id: parseInt(payload.sub),
                            email: payload.email,
                            name: payload.name || "User",
                            role: payload.role || "USER",
                            isActive: true,
                            emailVerified: true,
                            mustChangePassword: payload.must_change_password || false,
                        });
                    }
                } catch (error) {
                    console.error("Failed to parse token:", error);
                    tokenStorage.clearTokens();
                    setUser(null);
                }
            }

            setIsLoading(false);
        };

        initAuth();
    }, []);

    useEffect(() => {
        const onSessionExpired = () => setUser(null);
        window.addEventListener(SESSION_EXPIRED_EVENT, onSessionExpired);
        return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onSessionExpired);
    }, []);

    const login = (user: User, accessToken: string, refreshToken: string, rememberMe: boolean = false) => {
        setUser(user);
        tokenStorage.setTokens(accessToken, refreshToken, rememberMe);
    };

    const logout = () => {
        setUser(null);
        tokenStorage.clearTokens();
        redirectToLogin();
    };

    const isAdmin = () => {
        return user?.role === "ADMIN";
    };

    const isManager = () => {
        return user?.role === "MANAGER";
    };

    const hasHRRole = () => {
        return user?.role === "HR";
    };

    const isLoanAgent = () => {
        return user?.role === "LOAN_AGENT";
    };

    const hasLoanAccess = () => {
        return isAdmin() || isManager() || isLoanAgent();
    };

    const isAdminOrHR = () => {
        return user?.role === "ADMIN" || user?.role === "HR";
    };

    const isAdminOrManager = () => {
        return isAdmin() || isManager();
    };

    const isRecruitmentManager = () => {
        return isAdminOrHR() || isManager();
    };

    const isLoanManager = () => {
        return isAdminOrManager();
    };

    const hasRole = (role: string) => {
        return user?.role === role;
    };

    const hasAnyRole = (roles: string[]) => {
        return user ? roles.includes(user.role) : false;
    };

    const clearMustChangePassword = () => {
        if (user) {
            setUser({ ...user, mustChangePassword: false });
        }
    };

    return (
        <AuthContext.Provider
            value={{
                user,
                isAuthenticated: !!user,
                isLoading,
                mustChangePassword: user?.mustChangePassword || false,
                login,
                logout,
                isAdmin,
                isManager,
                hasHRRole,
                isLoanAgent,
                hasLoanAccess,
                isAdminOrHR,
                isAdminOrManager,
                isRecruitmentManager,
                isLoanManager,
                hasRole,
                hasAnyRole,
                clearMustChangePassword,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
}
