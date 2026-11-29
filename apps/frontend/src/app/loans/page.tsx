'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
    Target,
    PhoneCall,
    ListTodo,
    CalendarClock,
    Users,
    CheckCircle2,
    ArrowUpRight,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLoanDashboard, refreshLoanData } from '@/hooks/useLoans';
import {
    LoanAccessDenied,
    LoanBadge,
    LoanListSkeleton,
    LoanSectionTitle,
    LoanStatCard,
    formatLoanDateTime,
} from '@/components/loans/loan-ui';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { loanApi, type LoanCallLog, type LoanTask } from '@/lib/loans';

function metric(metrics: Record<string, unknown>, key: string): number {
    const value = metrics[key];
    return typeof value === 'number' ? value : 0;
}

interface EmployeeActivity {
    employee_name: string;
    calls: LoanCallLog[];
    tasks: LoanTask[];
}

export default function LoanDashboardPage() {
    const { isLoanManager, isLoading: authLoading } = useAuth();
    const { dashboard, isLoading, refresh } = useLoanDashboard();
    const [selectedEmployee, setSelectedEmployee] = useState<string | null>(null);
    const [activity, setActivity] = useState<EmployeeActivity | null>(null);
    const [activityLoading, setActivityLoading] = useState(false);

    const openEmployee = async (employeeId: string, employeeName: string) => {
        setSelectedEmployee(employeeId);
        setActivity(null);
        setActivityLoading(true);
        try {
            const [calls, tasks] = await Promise.all([
                loanApi.callLogs({ employee_id: employeeId }),
                loanApi.tasks({ employee_id: employeeId }),
            ]);
            setActivity({
                employee_name: employeeName,
                calls: calls.call_logs ?? [],
                tasks: tasks.tasks ?? [],
            });
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to load employee activity');
        } finally {
            setActivityLoading(false);
        }
    };

    if (authLoading || isLoading) return <LoanListSkeleton rows={6} />;

    const metrics = dashboard?.metrics ?? {};
    const manager = Boolean(isLoanManager());

    if (manager) {
        return (
            <div className="space-y-6 p-4 md:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-2xl font-semibold text-foreground">Loan Processing Dashboard</h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Monitor allocation, daily call performance and follow-ups across your team.
                        </p>
                    </div>
                    <div className="flex gap-2">
                        <Button variant="outline" size="sm" onClick={() => { refresh(); refreshLoanData(); }}>
                            Refresh
                        </Button>
                        <Button size="sm" asChild className="bg-gray-900 text-white hover:bg-gray-800 dark:bg-gray-100 dark:text-gray-900">
                            <Link href="/loans/reports">View Reports</Link>
                        </Button>
                    </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <LoanStatCard label="Total Clients" value={metric(metrics, 'total_clients')} icon={<Users className="h-4 w-4" />} />
                    <LoanStatCard label="Allocated Clients" value={metric(metrics, 'allocated_clients')} hint={`${metric(metrics, 'unallocated_clients')} unallocated`} icon={<Users className="h-4 w-4" />} />
                    <LoanStatCard label="Calls Today" value={metric(metrics, 'calls_today')} icon={<PhoneCall className="h-4 w-4" />} highlight />
                    <LoanStatCard label="Pending Tasks" value={metric(metrics, 'pending_tasks')} icon={<ListTodo className="h-4 w-4" />} />
                    <LoanStatCard label="Follow-ups Due" value={metric(metrics, 'follow_ups_due')} icon={<CalendarClock className="h-4 w-4" />} highlight />
                    <LoanStatCard label="Completed Tasks" value={metric(metrics, 'completed_tasks')} icon={<CheckCircle2 className="h-4 w-4" />} />
                    <LoanStatCard label="Team Size" value={metric(metrics, 'total_employees')} icon={<Users className="h-4 w-4" />} />
                </div>

                <section className="rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
                    <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-800">
                        <LoanSectionTitle
                            title="Employee Performance"
                            description="Daily targets and completion rates. Select an employee to view their activity."
                        />
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-gray-200 bg-gray-50 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
                                    <th className="px-5 py-3">Employee</th>
                                    <th className="px-4 py-3">Target</th>
                                    <th className="px-4 py-3">Calls</th>
                                    <th className="px-4 py-3">Connected</th>
                                    <th className="px-4 py-3">No Answer</th>
                                    <th className="px-4 py-3">Pending</th>
                                    <th className="px-4 py-3">Follow-ups</th>
                                    <th className="px-4 py-3">Completion</th>
                                    <th className="px-4 py-3" />
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                                {dashboard?.employees?.length ? dashboard.employees.map((employee) => (
                                    <tr key={employee.employee_id} className="hover:bg-gray-50/80 dark:hover:bg-gray-800/40">
                                        <td className="px-5 py-3 font-medium">{employee.employee_name}</td>
                                        <td className="px-4 py-3">{employee.daily_target}</td>
                                        <td className="px-4 py-3">{employee.calls_completed}</td>
                                        <td className="px-4 py-3">{employee.connected_calls}</td>
                                        <td className="px-4 py-3">{employee.no_answer}</td>
                                        <td className="px-4 py-3">{employee.pending}</td>
                                        <td className="px-4 py-3">{employee.follow_ups}</td>
                                        <td className="px-4 py-3">{employee.completion_rate}%</td>
                                        <td className="px-4 py-3">
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                className="h-8 gap-1 text-orange-600"
                                                onClick={() => openEmployee(employee.employee_id, employee.employee_name)}
                                            >
                                                Activity <ArrowUpRight className="h-3.5 w-3.5" />
                                            </Button>
                                        </td>
                                    </tr>
                                )) : (
                                    <tr>
                                        <td colSpan={9} className="px-5 py-8 text-center text-muted-foreground">
                                            No employees yet. Add employees from the Employees page.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>

                <Dialog open={Boolean(selectedEmployee)} onOpenChange={(open) => !open && setSelectedEmployee(null)}>
                    <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
                        <DialogHeader>
                            <DialogTitle>{activity?.employee_name ?? 'Employee'} · Activity</DialogTitle>
                            <DialogDescription>Recent calls and tasks for this employee.</DialogDescription>
                        </DialogHeader>
                        {activityLoading && <LoanListSkeleton rows={4} />}
                        {!activityLoading && activity && (
                            <div className="space-y-5">
                                <div>
                                    <h3 className="mb-2 text-sm font-semibold">Recent Calls</h3>
                                    <div className="space-y-2">
                                        {activity.calls.length ? activity.calls.slice(0, 8).map((call) => (
                                            <div key={call.id} className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-800">
                                                <span>{call.client_name}</span>
                                                <div className="flex items-center gap-2">
                                                    <LoanBadge value={call.call_status} />
                                                    <span className="text-xs text-muted-foreground">{formatLoanDateTime(call.call_at)}</span>
                                                </div>
                                            </div>
                                        )) : <p className="text-sm text-muted-foreground">No calls logged yet.</p>}
                                    </div>
                                </div>
                                <div>
                                    <h3 className="mb-2 text-sm font-semibold">Recent Tasks</h3>
                                    <div className="space-y-2">
                                        {activity.tasks.length ? activity.tasks.slice(0, 8).map((task) => (
                                            <div key={task.id} className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-800">
                                                <span>{task.client_name} · {task.task_type}</span>
                                                <LoanBadge value={task.status} />
                                            </div>
                                        )) : <p className="text-sm text-muted-foreground">No tasks assigned yet.</p>}
                                    </div>
                                </div>
                            </div>
                        )}
                    </DialogContent>
                </Dialog>
            </div>
        );
    }

    if (!dashboard) return <LoanAccessDenied message="No loan dashboard data is available for your account." />;

    const employeeMetrics = dashboard.metrics;
    return (
        <div className="space-y-6 p-4 md:p-6">
            <div>
                <h1 className="text-2xl font-semibold text-foreground">My Loan Dashboard</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Your daily target, assigned clients and follow-ups at a glance.
                </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <LoanStatCard
                    label="Daily Target"
                    value={`${metric(employeeMetrics, 'calls_completed_today')} / ${metric(employeeMetrics, 'daily_target')}`}
                    hint="Calls completed today"
                    icon={<Target className="h-4 w-4" />}
                    highlight
                />
                <LoanStatCard label="Calls Completed Today" value={metric(employeeMetrics, 'calls_completed_today')} icon={<PhoneCall className="h-4 w-4" />} />
                <LoanStatCard label="Pending Tasks" value={metric(employeeMetrics, 'pending_tasks')} icon={<ListTodo className="h-4 w-4" />} />
                <LoanStatCard label="Follow-ups Due" value={metric(employeeMetrics, 'follow_ups_due')} icon={<CalendarClock className="h-4 w-4" />} highlight />
            </div>

            <section className="rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
                <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-gray-800">
                    <div>
                        <h2 className="text-lg font-semibold">Recent Tasks</h2>
                        <p className="mt-1 text-sm text-muted-foreground">Allocated clients: {metric(employeeMetrics, 'allocated_clients')}</p>
                    </div>
                    <Button size="sm" asChild variant="outline">
                        <Link href="/loans/tasks">My Tasks</Link>
                    </Button>
                </div>
                <div className="divide-y divide-gray-100 dark:divide-gray-800">
                    {(dashboard.items as unknown as LoanTask[]).length ? (dashboard.items as unknown as LoanTask[]).map((task) => (
                        <div key={task.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                            <div>
                                <div className="font-medium">{task.client_name} · {task.task_type}</div>
                                <div className="text-xs text-muted-foreground">Task {task.task_id}</div>
                            </div>
                            <LoanBadge value={task.status} />
                        </div>
                    )) : (
                        <p className="px-5 py-8 text-center text-sm text-muted-foreground">No tasks assigned yet.</p>
                    )}
                </div>
            </section>
        </div>
    );
}
