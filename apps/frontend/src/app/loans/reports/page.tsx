'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import {
    Download,
    Target,
    PhoneCall,
    ListTodo,
    CalendarClock,
    CheckCircle2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    LoanAccessDenied,
    LoanBadge,
    LoanListSkeleton,
    LoanSectionTitle,
    LoanStatCard,
    formatLoanDateTime,
    loanLabel,
} from '@/components/loans/loan-ui';
import { useAuth } from '@/contexts/AuthContext';
import { useLoanReports } from '@/hooks/useLoans';
import { loanApi, type LoanCallLog } from '@/lib/loans';

function metric(metrics: Record<string, unknown>, key: string): number {
    const value = metrics[key];
    return typeof value === 'number' ? value : 0;
}

function breakdown(metrics: Record<string, unknown>, key: string): [string, number][] {
    const value = metrics[key];
    if (!value || typeof value !== 'object') return [];
    return Object.entries(value as Record<string, number>).sort((a, b) => b[1] - a[1]);
}

export default function LoanReportsPage() {
    const { isLoanManager, isLoading: authLoading } = useAuth();
    const manager = Boolean(isLoanManager());
    const { reports, isLoading } = useLoanReports(manager);
    const [exporting, setExporting] = useState<string | null>(null);

    const exportData = async (type: 'clients' | 'tasks' | 'call-logs' | 'follow-ups') => {
        setExporting(type);
        try {
            await loanApi.export(type);
            toast.success('Export downloaded');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to export data');
        } finally {
            setExporting(null);
        }
    };

    if (authLoading) return <LoanListSkeleton rows={4} />;
    if (!manager) return <LoanAccessDenied message="Only managers and admins can view loan reports." />;
    if (isLoading) return <LoanListSkeleton rows={8} />;
    if (!reports) return <LoanAccessDenied message="No report data is available yet." />;

    const metrics = reports.metrics;
    const callStatus = breakdown(metrics, 'call_status_counts');
    const clientResponses = breakdown(metrics, 'client_response_counts');
    const maxStatus = Math.max(1, ...callStatus.map(([, value]) => value));
    const maxResponse = Math.max(1, ...clientResponses.map(([, value]) => value));
    const recentCalls = reports.items as unknown as LoanCallLog[];

    return (
        <div className="space-y-6 p-4 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold text-foreground">Loan Processing Reports</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Today&apos;s call performance, response mix and team completion rates.
                    </p>
                </div>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button size="sm" className="bg-gray-900 text-white hover:bg-gray-800 dark:bg-gray-100 dark:text-gray-900">
                            <Download className="mr-1.5 h-4 w-4" />
                            {exporting ? 'Preparing...' : 'Export Data'}
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => exportData('clients')}>Clients CSV</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => exportData('tasks')}>Tasks CSV</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => exportData('call-logs')}>Call Logs CSV</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => exportData('follow-ups')}>Follow-ups CSV</DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <LoanStatCard label="Total Clients" value={metric(metrics, 'total_clients')} />
                <LoanStatCard label="Allocated Clients" value={metric(metrics, 'allocated_clients')} hint={`${metric(metrics, 'unallocated_clients')} unallocated`} />
                <LoanStatCard label="Calls Today" value={metric(metrics, 'calls_today')} icon={<PhoneCall className="h-4 w-4" />} highlight />
                <LoanStatCard label="Pending Tasks" value={metric(metrics, 'pending_tasks')} icon={<ListTodo className="h-4 w-4" />} />
                <LoanStatCard label="Follow-ups Due" value={metric(metrics, 'follow_ups_due')} icon={<CalendarClock className="h-4 w-4" />} highlight />
                <LoanStatCard label="Completed Tasks" value={metric(metrics, 'completed_tasks')} icon={<CheckCircle2 className="h-4 w-4" />} />
                <LoanStatCard label="Team Size" value={metric(metrics, 'total_employees')} icon={<Target className="h-4 w-4" />} />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900">
                    <LoanSectionTitle title="Call Status Breakdown" description="Today's calls by outcome" />
                    <div className="space-y-3">
                        {callStatus.length ? callStatus.map(([key, value]) => (
                            <div key={key}>
                                <div className="mb-1 flex items-center justify-between text-sm">
                                    <span className="text-muted-foreground">{loanLabel(key)}</span>
                                    <span className="font-medium">{value}</span>
                                </div>
                                <div className="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                                    <div
                                        className="h-full rounded-full bg-orange-500"
                                        style={{ width: `${Math.max(4, (value / maxStatus) * 100)}%` }}
                                    />
                                </div>
                            </div>
                        )) : <p className="text-sm text-muted-foreground">No calls logged today.</p>}
                    </div>
                </section>

                <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900">
                    <LoanSectionTitle title="Client Response Breakdown" description="Today's calls by client response" />
                    <div className="space-y-3">
                        {clientResponses.length ? clientResponses.map(([key, value]) => (
                            <div key={key}>
                                <div className="mb-1 flex items-center justify-between text-sm">
                                    <span className="text-muted-foreground">{loanLabel(key)}</span>
                                    <span className="font-medium">{value}</span>
                                </div>
                                <div className="h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                                    <div
                                        className="h-full rounded-full bg-blue-500"
                                        style={{ width: `${Math.max(4, (value / maxResponse) * 100)}%` }}
                                    />
                                </div>
                            </div>
                        )) : <p className="text-sm text-muted-foreground">No responses recorded today.</p>}
                    </div>
                </section>
            </div>

            <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
                <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-800">
                    <LoanSectionTitle title="Employee Performance" description="Daily target versus actual calls and task completion" />
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-gray-200 bg-gray-50 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
                                <th className="px-5 py-3">Employee</th>
                                <th className="px-4 py-3">Daily Target</th>
                                <th className="px-4 py-3">Calls</th>
                                <th className="px-4 py-3">Connected</th>
                                <th className="px-4 py-3">No Answer</th>
                                <th className="px-4 py-3">Pending</th>
                                <th className="px-4 py-3">Follow-ups</th>
                                <th className="px-4 py-3">Completion</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                            {reports.employees?.length ? reports.employees.map((employee) => (
                                <tr key={employee.employee_id} className="hover:bg-gray-50/80 dark:hover:bg-gray-800/40">
                                    <td className="px-5 py-3 font-medium">{employee.employee_name}</td>
                                    <td className="px-4 py-3">{employee.daily_target}</td>
                                    <td className="px-4 py-3">{employee.calls_completed}</td>
                                    <td className="px-4 py-3">{employee.connected_calls}</td>
                                    <td className="px-4 py-3">{employee.no_answer}</td>
                                    <td className="px-4 py-3">{employee.pending}</td>
                                    <td className="px-4 py-3">{employee.follow_ups}</td>
                                    <td className="px-4 py-3">{employee.completion_rate}%</td>
                                </tr>
                            )) : (
                                <tr>
                                    <td colSpan={8} className="px-5 py-8 text-center text-muted-foreground">No employees yet.</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </section>

            <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
                <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-800">
                    <LoanSectionTitle title="Recent Calls" description="Latest logged calls across the team" />
                </div>
                <div className="divide-y divide-gray-100 dark:divide-gray-800">
                    {recentCalls.length ? recentCalls.slice(0, 10).map((call) => (
                        <div key={call.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                            <div>
                                <div className="font-medium">{call.client_name}</div>
                                <div className="text-xs text-muted-foreground">{call.employee_name} · {formatLoanDateTime(call.call_at)}</div>
                            </div>
                            <div className="flex items-center gap-2">
                                <LoanBadge value={call.call_status} />
                                <LoanBadge value={call.client_response} />
                            </div>
                        </div>
                    )) : <p className="px-5 py-8 text-center text-sm text-muted-foreground">No calls logged yet.</p>}
                </div>
            </section>
        </div>
    );
}
