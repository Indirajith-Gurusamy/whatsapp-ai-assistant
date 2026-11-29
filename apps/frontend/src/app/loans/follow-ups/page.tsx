'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { CalendarClock, CheckCircle2 } from 'lucide-react';
import { DataTable } from '@/components/data/DataTable';
import { ListPageShell } from '@/components/data/ListPageShell';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DatePicker } from '@/components/ui/date-picker';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
    LoanBadge,
    LoanListSkeleton,
    formatLoanDate,
    formatLoanDateTime,
    isLoanOverdue,
    isSameLoanDay,
} from '@/components/loans/loan-ui';
import { useAuth } from '@/contexts/AuthContext';
import { useLoanEmployees, useLoanFollowUps, refreshLoanData } from '@/hooks/useLoans';
import { loanApi, type LoanFollowUp } from '@/lib/loans';
import type { TableFilterField } from '@/lib/table-filter';

function toIsoDate(date: string): string | null {
    if (!date) return null;
    const parsed = new Date(`${date}T09:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function toDateInput(value: string | null | undefined): string {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export default function LoanFollowUpsPage() {
    const { isLoanManager } = useAuth();
    const manager = Boolean(isLoanManager());
    const { followUps, isLoading } = useLoanFollowUps();
    const { employees } = useLoanEmployees(manager);
    const [isExporting, setIsExporting] = useState(false);
    const [rescheduling, setRescheduling] = useState<LoanFollowUp | null>(null);
    const [newDate, setNewDate] = useState('');
    const [newReason, setNewReason] = useState('');
    const [saving, setSaving] = useState(false);

    const filterFields: TableFilterField[] = [
        { key: 'client_name', label: 'Client', type: 'text', valueInput: 'select' },
        {
            key: 'employee_name',
            label: 'Employee',
            type: 'text',
            valueInput: 'select',
            staticOptions: employees.map((employee) => employee.name),
        },
        {
            key: 'status',
            label: 'Status',
            type: 'text',
            valueInput: 'select',
            staticOptions: ['PENDING', 'COMPLETED', 'CANCELLED'],
        },
        { key: 'due_date', label: 'Follow-up Date', type: 'date', valueInput: 'date' },
        {
            key: 'urgency',
            label: 'Due',
            type: 'text',
            valueInput: 'select',
            staticOptions: ['Due Today', 'Overdue', 'Upcoming'],
            getValue: (item) => {
                if (item.status === 'COMPLETED' || item.status === 'CANCELLED') return '';
                const due = item.due_date as string | undefined;
                if (!due) return '';
                if (isSameLoanDay(due)) return 'Due Today';
                return isLoanOverdue(due) ? 'Overdue' : 'Upcoming';
            },
        },
    ];

    const complete = async (item: LoanFollowUp) => {
        try {
            await loanApi.updateFollowUp(item.id, { status: 'COMPLETED' });
            toast.success(`Follow-up for ${item.client_name} completed`);
            await refreshLoanData();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to complete follow-up');
        }
    };

    const openReschedule = (item: LoanFollowUp) => {
        setRescheduling(item);
        setNewDate(toDateInput(item.due_date));
        setNewReason(item.reason ?? '');
    };

    const saveReschedule = async () => {
        if (!rescheduling) return;
        if (!newDate) {
            toast.error('Select a follow-up date');
            return;
        }
        setSaving(true);
        try {
            await loanApi.updateFollowUp(rescheduling.id, {
                due_date: toIsoDate(newDate)!,
                reason: newReason.trim() || null,
            });
            toast.success('Follow-up rescheduled');
            await refreshLoanData();
            setRescheduling(null);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to reschedule follow-up');
        } finally {
            setSaving(false);
        }
    };

    const exportFollowUps = async () => {
        setIsExporting(true);
        try {
            await loanApi.export('follow-ups');
            toast.success('Follow-ups exported');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to export follow-ups');
        } finally {
            setIsExporting(false);
        }
    };

    if (isLoading) return <LoanListSkeleton />;

    const columns = [
        {
            key: 'client_name',
            header: 'Client',
            cell: (item: LoanFollowUp) => (
                <div className="max-w-[180px]">
                    <div className="truncate font-medium">{item.client_name}</div>
                    <div className="truncate text-xs text-muted-foreground">{item.client_id}</div>
                </div>
            ),
        },
        { key: 'employee_name', header: 'Employee', cell: (item: LoanFollowUp) => item.employee_name },
        {
            key: 'original_call',
            header: 'Original Call',
            cell: (item: LoanFollowUp) => (
                <span className="text-muted-foreground">
                    {item.original_call_at ? `${formatLoanDateTime(item.original_call_at)}${item.call_log_id ? ` · ${item.call_log_id}` : ''}` : '-'}
                </span>
            ),
        },
        {
            key: 'due_date',
            header: 'Follow-up Date',
            cell: (item: LoanFollowUp) => {
                const active = item.status === 'PENDING';
                const dueToday = active && isSameLoanDay(item.due_date);
                const overdue = active && isLoanOverdue(item.due_date) && !dueToday;
                return (
                    <div className="flex flex-col gap-1">
                        <span className={overdue ? 'font-medium text-red-600 dark:text-red-400' : dueToday ? 'font-medium text-orange-600 dark:text-orange-400' : 'text-muted-foreground'}>
                            {formatLoanDate(item.due_date)}
                        </span>
                        {dueToday && (
                            <span className="inline-flex w-fit items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-orange-800 dark:bg-orange-900 dark:text-orange-200">
                                <CalendarClock className="h-3 w-3" /> Due Today
                            </span>
                        )}
                    </div>
                );
            },
        },
        {
            key: 'reason',
            header: 'Reason / Notes',
            className: 'max-w-[240px]',
            cell: (item: LoanFollowUp) => (
                <span className="block max-w-[240px] truncate text-muted-foreground" title={item.reason ?? undefined}>
                    {item.reason || '-'}
                </span>
            ),
        },
        { key: 'status', header: 'Status', cell: (item: LoanFollowUp) => <LoanBadge value={item.status} /> },
        {
            key: 'actions',
            header: 'Action',
            cell: (item: LoanFollowUp) => (
                <div className="flex items-center gap-1">
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 gap-1 text-green-600 hover:text-green-700"
                        disabled={item.status !== 'PENDING'}
                        onClick={() => complete(item)}
                    >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Complete
                    </Button>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-8"
                        disabled={item.status !== 'PENDING'}
                        onClick={() => openReschedule(item)}
                    >
                        Reschedule
                    </Button>
                </div>
            ),
        },
    ];

    return (
        <>
            <ListPageShell>
                <DataTable
                    data={followUps}
                    columns={columns}
                    searchFields={['client_name', 'employee_name', 'reason']}
                    searchPlaceholder="Search follow-ups..."
                    filterFields={filterFields}
                    emptyMessage="No follow-ups scheduled"
                    onExport={exportFollowUps}
                    isExporting={isExporting}
                    showSelection={false}
                />
            </ListPageShell>

            <Dialog open={Boolean(rescheduling)} onOpenChange={(open) => !open && setRescheduling(null)}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Reschedule Follow-up</DialogTitle>
                        <DialogDescription>{rescheduling?.client_name ?? '-'}</DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-2">
                        <div className="grid gap-2">
                            <Label>Follow-up Date</Label>
                            <DatePicker value={newDate} onChange={setNewDate} />
                        </div>
                        <div className="grid gap-2">
                            <Label htmlFor="loan-followup-reschedule-reason">Reason / Notes</Label>
                            <Textarea
                                id="loan-followup-reschedule-reason"
                                value={newReason}
                                onChange={(event) => setNewReason(event.target.value)}
                                rows={3}
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setRescheduling(null)} disabled={saving}>Cancel</Button>
                        <Button onClick={saveReschedule} disabled={saving}>{saving ? 'Saving...' : 'Save Follow-up'}</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
