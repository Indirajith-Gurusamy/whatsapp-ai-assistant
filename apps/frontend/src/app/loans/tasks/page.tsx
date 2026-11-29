'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Calendar, Phone, MoreVertical, CheckCheck } from 'lucide-react';
import { DataTable } from '@/components/data/DataTable';
import { ListPageShell } from '@/components/data/ListPageShell';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    LoanBadge,
    LoanListSkeleton,
    formatLoanDate,
    formatLoanDateTime,
    isLoanOverdue,
} from '@/components/loans/loan-ui';
import {
    AddLoanNoteDialog,
    CreateLoanTaskDialog,
    LogCallDialog,
    ScheduleFollowUpDialog,
    UpdateLoanTaskDialog,
} from '@/components/loans/LoanTaskDialogs';
import { useAuth } from '@/contexts/AuthContext';
import { useLoanClients, useLoanEmployees, useLoanMe, useLoanTasks, refreshLoanData } from '@/hooks/useLoans';
import {
    LOAN_TASK_PRIORITIES,
    LOAN_TASK_STATUSES,
    loanApi,
    type LoanTask,
} from '@/lib/loans';
import type { TableFilterField } from '@/lib/table-filter';

const filterFields: TableFilterField[] = [
    {
        key: 'status',
        label: 'Status',
        type: 'text',
        valueInput: 'select',
        staticOptions: LOAN_TASK_STATUSES.map((item) => item.label),
    },
    {
        key: 'priority',
        label: 'Priority',
        type: 'text',
        valueInput: 'select',
        staticOptions: LOAN_TASK_PRIORITIES.map((item) => item.label),
    },
    { key: 'due_date', label: 'Due Date', type: 'date', valueInput: 'date' },
    { key: 'employee_name', label: 'Employee', type: 'text', valueInput: 'select' },
    { key: 'client_name', label: 'Client', type: 'text', valueInput: 'select' },
];

type ActionKind = 'log' | 'update' | 'followup' | 'note' | null;

export default function LoanTasksPage() {
    const { isLoanManager } = useAuth();
    const manager = Boolean(isLoanManager());
    const { context } = useLoanMe();
    const { tasks, isLoading } = useLoanTasks();
    const { clients } = useLoanClients();
    const { employees } = useLoanEmployees(manager);
    const [selectedIds, setSelectedIds] = useState<(number | string)[]>([]);
    const [activeTask, setActiveTask] = useState<LoanTask | null>(null);
    const [action, setAction] = useState<ActionKind>(null);
    const [createOpen, setCreateOpen] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [bulkSaving, setBulkSaving] = useState(false);

    const markComplete = async (task: LoanTask) => {
        try {
            await loanApi.updateTask(task.id, { status: 'COMPLETED' });
            toast.success(`Task ${task.task_id} completed`);
            await refreshLoanData();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to complete task');
        }
    };

    const bulkComplete = async () => {
        if (!selectedIds.length) return;
        setBulkSaving(true);
        try {
            await Promise.all(selectedIds.map((id) => loanApi.updateTask(String(id), { status: 'COMPLETED' })));
            toast.success(`${selectedIds.length} task(s) completed`);
            setSelectedIds([]);
            await refreshLoanData();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to complete selected tasks');
        } finally {
            setBulkSaving(false);
        }
    };

    const exportTasks = async () => {
        setIsExporting(true);
        try {
            await loanApi.export('tasks');
            toast.success('Tasks exported');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to export tasks');
        } finally {
            setIsExporting(false);
        }
    };

    if (isLoading) return <LoanListSkeleton />;

    const columns = [
        {
            key: 'task_id',
            header: 'Task ID',
            cell: (item: LoanTask) => <span className="font-medium text-foreground">{item.task_id}</span>,
        },
        {
            key: 'client_name',
            header: 'Client',
            cell: (item: LoanTask) => (
                <div className="max-w-[180px]">
                    <div className="truncate font-medium">{item.client_name}</div>
                    <div className="truncate text-xs text-muted-foreground">{item.client_id}</div>
                </div>
            ),
        },
        { key: 'task_type', header: 'Task Type', cell: (item: LoanTask) => item.task_type },
        {
            key: 'due_date',
            header: 'Due Date',
            cell: (item: LoanTask) => (
                <span className={`inline-flex items-center gap-1.5 ${isLoanOverdue(item.due_date) && item.status !== 'COMPLETED' ? 'font-medium text-red-600' : 'text-muted-foreground'}`}>
                    <Calendar className="h-3.5 w-3.5" />
                    {formatLoanDate(item.due_date)}
                </span>
            ),
        },
        { key: 'status', header: 'Status', cell: (item: LoanTask) => <LoanBadge value={item.status} /> },
        {
            key: 'last_call',
            header: 'Last Call',
            cell: (item: LoanTask) => (
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Phone className="h-3.5 w-3.5" />
                    {formatLoanDateTime(item.last_call_at)}
                </span>
            ),
        },
        {
            key: 'follow_up',
            header: 'Follow-up',
            cell: (item: LoanTask) => (
                <span className="text-muted-foreground">{formatLoanDate(item.follow_up_date)}</span>
            ),
        },
        {
            key: 'actions',
            header: 'Actions',
            cell: (item: LoanTask) => (
                <div onClick={(event) => event.stopPropagation()}>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label="Task actions">
                                <MoreVertical className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => { setActiveTask(item); setAction('log'); }}>Log Call</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => { setActiveTask(item); setAction('update'); }}>Update Task</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => { setActiveTask(item); setAction('followup'); }}>Schedule Follow-up</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => { setActiveTask(item); setAction('note'); }}>Add Note</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                                disabled={item.status === 'COMPLETED'}
                                onClick={() => markComplete(item)}
                            >
                                Mark Complete
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            ),
        },
    ];

    return (
        <ListPageShell>
            <DataTable
                data={tasks}
                columns={columns}
                searchFields={['task_id', 'client_name', 'task_type'] as (keyof LoanTask)[]}
                searchPlaceholder="Search tasks..."
                filterFields={filterFields}
                emptyMessage="No tasks assigned"
                showSelection
                selectedIds={selectedIds}
                onSelectionChange={setSelectedIds}
                onExport={exportTasks}
                isExporting={isExporting}
                addLabel="New Task"
                onAdd={manager ? () => setCreateOpen(true) : undefined}
                belowToolbar={
                    selectedIds.length > 0 ? (
                        <div className="flex items-center gap-3 border-b border-orange-200 bg-orange-50 px-5 py-2 text-sm dark:border-orange-900 dark:bg-orange-950/30">
                            <span className="font-medium">{selectedIds.length} selected</span>
                            <Button size="sm" variant="outline" onClick={bulkComplete} disabled={bulkSaving}>
                                <CheckCheck className="mr-1.5 h-3.5 w-3.5" />
                                {bulkSaving ? 'Updating...' : 'Mark Complete'}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>Clear</Button>
                        </div>
                    ) : undefined
                }
            />

            <LogCallDialog
                open={action === 'log'}
                onOpenChange={(open) => !open && setAction(null)}
                task={activeTask}
                employee={context?.employee ?? null}
            />
            <UpdateLoanTaskDialog
                open={action === 'update'}
                onOpenChange={(open) => !open && setAction(null)}
                task={activeTask}
                isManager={manager}
            />
            <ScheduleFollowUpDialog
                open={action === 'followup'}
                onOpenChange={(open) => !open && setAction(null)}
                task={activeTask}
            />
            <AddLoanNoteDialog
                open={action === 'note'}
                onOpenChange={(open) => !open && setAction(null)}
                task={activeTask}
            />
            {manager && (
                <CreateLoanTaskDialog
                    open={createOpen}
                    onOpenChange={setCreateOpen}
                    clients={clients}
                    employees={employees}
                />
            )}
        </ListPageShell>
    );
}
