'use client';

import { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function loanLabel(value: string | null | undefined): string {
    if (!value) return '-';
    return value
        .toLowerCase()
        .split('_')
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

export function formatLoanDate(value: string | null | undefined): string {
    if (!value) return '-';
    try {
        return new Date(value).toLocaleDateString();
    } catch {
        return '-';
    }
}

export function formatLoanDateTime(value: string | null | undefined): string {
    if (!value) return '-';
    try {
        return new Date(value).toLocaleString([], {
            month: 'short', day: 'numeric', year: 'numeric',
            hour: '2-digit', minute: '2-digit',
        });
    } catch {
        return '-';
    }
}

export function isSameLoanDay(value: string | null | undefined, reference = new Date()): boolean {
    if (!value) return false;
    const date = new Date(value);
    return (
        date.getFullYear() === reference.getFullYear() &&
        date.getMonth() === reference.getMonth() &&
        date.getDate() === reference.getDate()
    );
}

export function isLoanOverdue(value: string | null | undefined): boolean {
    if (!value) return false;
    return new Date(value).getTime() < Date.now();
}

const badgeTones: Record<string, string> = {
    PENDING: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300',
    IN_PROGRESS: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300',
    COMPLETED: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
    FOLLOW_UP_REQUIRED: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-300',
    CONNECTED: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
    NO_ANSWER: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300',
    BUSY: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-300',
    WRONG_NUMBER: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300',
    INTERESTED: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
    NOT_INTERESTED: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300',
    NEED_MORE_INFORMATION: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300',
    DOCUMENTS_REQUIRED: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-300',
    CALL_BACK: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-300',
    OTHER: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300',
    ACTIVE: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
    INACTIVE: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300',
    CANCELLED: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
    LOW: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300',
    MEDIUM: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300',
    HIGH: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-300',
    URGENT: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300',
};

export function LoanBadge({ value }: { value: string | null | undefined }) {
    if (!value) return <span className="text-muted-foreground">-</span>;
    return (
        <span className={cn(
            'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
            badgeTones[value] ?? 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300'
        )}>
            {loanLabel(value)}
        </span>
    );
}

export function LoanStatCard({
    label,
    value,
    hint,
    icon,
    highlight,
}: {
    label: string;
    value: ReactNode;
    hint?: string;
    icon?: ReactNode;
    highlight?: boolean;
}) {
    return (
        <div className={cn(
            'rounded-xl border bg-white p-4 shadow-sm dark:bg-gray-900',
            highlight
                ? 'border-orange-200 dark:border-orange-900/60 bg-orange-50/50 dark:bg-orange-950/20'
                : 'border-gray-200 dark:border-gray-800'
        )}>
            <div className="flex items-start justify-between gap-3">
                <div className="text-sm text-muted-foreground">{label}</div>
                {icon && <div className="text-orange-600 dark:text-orange-400">{icon}</div>}
            </div>
            <div className="mt-3 text-2xl font-semibold text-foreground">{value}</div>
            {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
        </div>
    );
}

export function LoanSectionTitle({ title, description }: { title: string; description?: string }) {
    return (
        <div className="mb-4">
            <h2 className="text-lg font-semibold text-foreground">{title}</h2>
            {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
    );
}

export function LoanAccessDenied({ message = 'You do not have permission to view this page.' }: { message?: string }) {
    return (
        <div className="flex min-h-[60vh] items-center justify-center">
            <div className="rounded-xl border border-gray-200 bg-white p-8 text-center shadow-sm dark:border-gray-800 dark:bg-gray-900">
                <h1 className="text-xl font-semibold">Access Denied</h1>
                <p className="mt-2 text-sm text-muted-foreground">{message}</p>
            </div>
        </div>
    );
}

export function LoanListSkeleton({ rows = 8 }: { rows?: number }) {
    return (
        <div className="space-y-3 p-5">
            {Array.from({ length: rows }).map((_, index) => (
                <div key={index} className="h-11 animate-pulse rounded-lg bg-muted/60" />
            ))}
        </div>
    );
}
