// Loan processing API client. Mirrors the existing recruitment.ts pattern and
// uses the same token storage / error handling as the rest of the app.

import { tokenStorage } from '@/lib/api';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
const BASE = '/api/v1/loan';

export type LoanStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FOLLOW_UP_REQUIRED';
export type LoanPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type LoanCallStatus = 'CONNECTED' | 'NO_ANSWER' | 'BUSY' | 'WRONG_NUMBER';
export type LoanClientResponse =
    | 'INTERESTED'
    | 'NOT_INTERESTED'
    | 'NEED_MORE_INFORMATION'
    | 'DOCUMENTS_REQUIRED'
    | 'CALL_BACK'
    | 'OTHER';
export type LoanFollowUpStatus = 'PENDING' | 'COMPLETED' | 'CANCELLED';

export interface LoanEmployee {
    id: string;
    employee_id: string;
    user_id: number;
    name: string;
    email: string;
    phone: string | null;
    role: 'USER' | 'LOAN_AGENT' | 'HR' | 'MANAGER' | 'ADMIN';
    status: string;
    daily_target: number;
    date_joined: string;
    created_at: string;
    updated_at: string;
}

export interface LoanClient {
    id: string;
    client_id: string;
    name: string;
    contact_number: string;
    email: string | null;
    loan_type: string | null;
    loan_status: string | null;
    assigned_employee_id: string | null;
    assigned_employee_name: string | null;
    status: string;
    task_count: number;
    call_count: number;
    created_at: string;
    updated_at: string;
}

export interface ClientImportResult {
    total_rows: number;
    created: number;
    skipped: number;
    errors: string[];
}

export interface AutoAllocateResult {
    allocated: number;
    unallocated_remaining: number;
    due_date: string;
    employees: Array<{
        employee_id: string;
        employee_name: string;
        target: number;
        allocated: number;
        client_ids: string[];
    }>;
}

export interface LoanTask {
    id: string;
    task_id: string;
    client_id: string;
    client_name: string;
    employee_id: string;
    employee_name: string;
    task_type: string;
    due_date: string | null;
    priority: LoanPriority;
    status: LoanStatus;
    notes: string | null;
    assigned_date: string;
    last_call_at: string | null;
    follow_up_date: string | null;
    created_at: string;
    updated_at: string;
}

export interface LoanCallLog {
    id: string;
    call_log_id: string;
    employee_id: string;
    employee_name: string;
    client_id: string;
    client_name: string;
    task_id: string | null;
    call_at: string;
    call_status: LoanCallStatus;
    client_response: LoanClientResponse;
    follow_up_required: boolean;
    follow_up_date: string | null;
    notes: string | null;
    created_at: string;
    updated_at: string;
}

export interface LoanFollowUp {
    id: string;
    follow_up_id: string;
    client_id: string;
    client_name: string;
    employee_id: string;
    employee_name: string;
    call_log_id: string | null;
    original_call_at: string | null;
    due_date: string;
    reason: string | null;
    status: LoanFollowUpStatus;
    completed_at: string | null;
    created_at: string;
    updated_at: string;
}

export interface LoanMetrics {
    [key: string]: string | number | Record<string, number> | undefined;
}

export interface LoanDashboard {
    metrics: LoanMetrics;
    employees: Array<{
        employee_id: string;
        employee_name: string;
        daily_target: number;
        calls_completed: number;
        connected_calls: number;
        no_answer: number;
        pending: number;
        follow_ups: number;
        completed_tasks: number;
        completion_rate: number;
        status: string;
    }>;
    items: Array<Record<string, unknown>>;
}

export interface LoanListResponse<T> {
    total: number;
    clients?: T[];
    tasks?: T[];
    call_logs?: T[];
    follow_ups?: T[];
    employees?: T[];
}

export interface LoanCallLogPayload {
    client_id: string;
    task_id?: string;
    call_status: LoanCallStatus;
    client_response: LoanClientResponse;
    follow_up_required: boolean;
    follow_up_date?: string | null;
    notes?: string | null;
}

export interface LoanTaskPayload {
    client_id?: string;
    employee_id?: string;
    task_type?: string;
    due_date?: string | null;
    priority?: LoanPriority;
    status?: LoanStatus;
    notes?: string | null;
}

export const LOAN_TASK_STATUSES: { value: LoanStatus; label: string }[] = [
    { value: 'PENDING', label: 'Pending' },
    { value: 'IN_PROGRESS', label: 'In Progress' },
    { value: 'COMPLETED', label: 'Completed' },
    { value: 'FOLLOW_UP_REQUIRED', label: 'Follow-up Required' },
];

export const LOAN_TASK_PRIORITIES: { value: LoanPriority; label: string }[] = [
    { value: 'LOW', label: 'Low' },
    { value: 'MEDIUM', label: 'Medium' },
    { value: 'HIGH', label: 'High' },
    { value: 'URGENT', label: 'Urgent' },
];

export const LOAN_CALL_STATUSES: { value: LoanCallStatus; label: string }[] = [
    { value: 'CONNECTED', label: 'Connected' },
    { value: 'NO_ANSWER', label: 'No Answer' },
    { value: 'BUSY', label: 'Busy' },
    { value: 'WRONG_NUMBER', label: 'Wrong Number' },
];

export const LOAN_CLIENT_RESPONSES: { value: LoanClientResponse; label: string }[] = [
    { value: 'INTERESTED', label: 'Interested' },
    { value: 'NOT_INTERESTED', label: 'Not Interested' },
    { value: 'NEED_MORE_INFORMATION', label: 'Need More Information' },
    { value: 'DOCUMENTS_REQUIRED', label: 'Documents Required' },
    { value: 'CALL_BACK', label: 'Call Back' },
    { value: 'OTHER', label: 'Other' },
];

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const token = tokenStorage.getToken();
    const headers: Record<string, string> = {};
    if (!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);
    try {
        const response = await fetch(`${API_BASE_URL}${endpoint}`, {
            ...options,
            headers,
            signal: controller.signal,
        });
        clearTimeout(timeoutId);
        if (!response.ok) {
            let message = `HTTP ${response.status}`;
            try {
                const data = await response.json();
                if (typeof data?.detail === 'string') message = data.detail;
                else if (Array.isArray(data?.detail)) {
                    message = data.detail.map((d: unknown) =>
                        typeof d === 'string' ? d : (d as { msg?: string }).msg ?? ''
                    ).filter(Boolean).join(', ');
                }
            } catch { /* ignore parse failure */ }
            throw new Error(message);
        }
        if (response.status === 204) return undefined as T;
        return await response.json();
    } catch (error) {
        clearTimeout(timeoutId);
        if (error instanceof Error && error.name === 'AbortError') {
            throw new Error('Request timed out. Is the backend running?');
        }
        throw error;
    }
}

function query(params: Record<string, string | number | boolean | undefined | null>): string {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
    });
    const result = search.toString();
    return result ? `?${result}` : '';
}

const get = <T>(path: string) => request<T>(`${BASE}${path}`);
const post = <T>(path: string, body?: unknown) =>
    request<T>(`${BASE}${path}`, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
const postForm = <T>(path: string, body: FormData) =>
    request<T>(`${BASE}${path}`, { method: 'POST', body });
const patch = <T>(path: string, body?: unknown) =>
    request<T>(`${BASE}${path}`, { method: 'PATCH', body: body === undefined ? undefined : JSON.stringify(body) });

export const loanApi = {
    me: () => get<{ employee: LoanEmployee | null; is_manager: boolean; user: { id: number; name: string; email: string; role: string } }>('/me'),

    employees: () => get<LoanListResponse<LoanEmployee>>('/employees'),
    createEmployee: (payload: {
        name: string;
        email: string;
        phone?: string;
        password?: string;
        role: 'LOAN_AGENT';
        daily_target: number;
    }) => post<LoanEmployee>('/employees', payload),
    updateEmployee: (id: string, payload: Record<string, unknown>) =>
        patch<LoanEmployee>(`/employees/${id}`, payload),

    clients: (params: Record<string, string | undefined> = {}) =>
        get<LoanListResponse<LoanClient>>(`/clients${query(params)}`),
    createClient: (payload: Record<string, unknown>) => post<LoanClient>('/clients', payload),
    updateClient: (id: string, payload: Record<string, unknown>) =>
        patch<LoanClient>(`/clients/${id}`, payload),
    assignClient: (id: string, employee_id: string | null) =>
        post<LoanClient>(`/clients/${id}/assign`, { employee_id }),
    importClients: (file: File) => {
        const form = new FormData();
        form.append('file', file);
        return postForm<ClientImportResult>('/clients/import', form);
    },
    autoAllocateClients: (payload: {
        due_date?: string;
        employee_ids?: string[];
        target_per_employee?: number;
        task_type?: string;
        priority?: LoanPriority;
        notes?: string | null;
    }) => post<AutoAllocateResult>('/clients/auto-allocate', payload),
    clientActivity: (id: string) => get<Record<string, unknown>>(`/clients/${id}/activity`),

    tasks: (params: Record<string, string | undefined> = {}) =>
        get<LoanListResponse<LoanTask>>(`/tasks${query(params)}`),
    createTask: (payload: LoanTaskPayload & { client_id: string; employee_id: string; task_type: string }) =>
        post<LoanTask>('/tasks', payload),
    updateTask: (id: string, payload: LoanTaskPayload) => patch<LoanTask>(`/tasks/${id}`, payload),

    callLogs: (params: Record<string, string | boolean | undefined> = {}) =>
        get<LoanListResponse<LoanCallLog>>(`/call-logs${query(params)}`),
    logCall: (payload: LoanCallLogPayload) => post<LoanCallLog>('/call-logs', payload),

    followUps: (params: Record<string, string | undefined> = {}) =>
        get<LoanListResponse<LoanFollowUp>>(`/follow-ups${query(params)}`),
    createFollowUp: (payload: {
        client_id: string;
        task_id?: string;
        call_log_id?: string;
        employee_id?: string;
        due_date: string;
        reason?: string | null;
    }) => post<LoanFollowUp>('/follow-ups', payload),
    updateFollowUp: (id: string, payload: { status?: string; due_date?: string; reason?: string | null }) =>
        patch<LoanFollowUp>(`/follow-ups/${id}`, payload),

    dashboard: () => get<LoanDashboard>('/dashboard'),
    reports: () => get<LoanDashboard>('/reports'),

    export: async (type: 'clients' | 'tasks' | 'call-logs' | 'follow-ups') => {
        const token = tokenStorage.getToken();
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const response = await fetch(`${API_BASE_URL}${BASE}/export?export_type=${type}`, { headers });
        if (!response.ok) {
            let message = `HTTP ${response.status}`;
            try {
                const data = await response.json();
                if (typeof data?.detail === 'string') message = data.detail;
            } catch { /* ignore parse failure */ }
            throw new Error(message);
        }
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${type.replace('-', '_')}_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    },
};
