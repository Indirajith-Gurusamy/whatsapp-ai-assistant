'use client';

import useSWR, { mutate as globalMutate } from 'swr';
import { loanApi } from '@/lib/loans';

export const LOAN_KEYS = {
    me: 'loan-me',
    employees: 'loan-employees',
    clients: 'loan-clients',
    tasks: 'loan-tasks',
    callLogs: 'loan-call-logs',
    followUps: 'loan-follow-ups',
    dashboard: 'loan-dashboard',
    reports: 'loan-reports',
} as const;

const swrOptions = {
    revalidateOnFocus: false,
    revalidateOnReconnect: true,
} as const;

/** Refresh every loan view after a mutation. */
export function refreshLoanData(): Promise<unknown>[] {
    return Object.values(LOAN_KEYS).map((key) => globalMutate(key));
}

export function useLoanMe() {
    const { data, error, isLoading, mutate } = useSWR(LOAN_KEYS.me, () => loanApi.me(), swrOptions);
    return { context: data, error, isLoading, refresh: mutate };
}

export function useLoanEmployees(enabled = true) {
    const { data, error, isLoading, mutate } = useSWR(
        enabled ? LOAN_KEYS.employees : null,
        () => loanApi.employees(),
        swrOptions,
    );
    return { employees: data?.employees ?? [], error, isLoading, refresh: mutate };
}

export function useLoanClients() {
    const { data, error, isLoading, mutate } = useSWR(LOAN_KEYS.clients, () => loanApi.clients(), swrOptions);
    return { clients: data?.clients ?? [], error, isLoading, refresh: mutate };
}

export function useLoanTasks() {
    const { data, error, isLoading, mutate } = useSWR(LOAN_KEYS.tasks, () => loanApi.tasks(), swrOptions);
    return { tasks: data?.tasks ?? [], error, isLoading, refresh: mutate };
}

export function useLoanCallLogs() {
    const { data, error, isLoading, mutate } = useSWR(LOAN_KEYS.callLogs, () => loanApi.callLogs(), swrOptions);
    return { callLogs: data?.call_logs ?? [], error, isLoading, refresh: mutate };
}

export function useLoanFollowUps() {
    const { data, error, isLoading, mutate } = useSWR(LOAN_KEYS.followUps, () => loanApi.followUps(), swrOptions);
    return { followUps: data?.follow_ups ?? [], error, isLoading, refresh: mutate };
}

export function useLoanDashboard() {
    const { data, error, isLoading, mutate } = useSWR(LOAN_KEYS.dashboard, () => loanApi.dashboard(), swrOptions);
    return { dashboard: data, error, isLoading, refresh: mutate };
}

export function useLoanReports(enabled = true) {
    const { data, error, isLoading, mutate } = useSWR(
        enabled ? LOAN_KEYS.reports : null,
        () => loanApi.reports(),
        swrOptions,
    );
    return { reports: data, error, isLoading, refresh: mutate };
}
