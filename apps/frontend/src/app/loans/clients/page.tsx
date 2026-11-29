'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Activity, MoreVertical, Upload, Users } from 'lucide-react';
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
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    LoanBadge,
    LoanListSkeleton,
    formatLoanDate,
    formatLoanDateTime,
} from '@/components/loans/loan-ui';
import { ClientDialog } from '@/components/loans/LoanAdminDialogs';
import { AutoAllocateDialog, ClientImportDialog } from '@/components/loans/LoanAllocationDialogs';
import { ToolbarActionLabel, toolbarInlineActionBtn } from '@/components/data/ListPageToolbar';
import { useAuth } from '@/contexts/AuthContext';
import {
    useLoanClients,
    useLoanEmployees,
    refreshLoanData,
} from '@/hooks/useLoans';
import {
    loanApi,
    type LoanCallLog,
    type LoanClient,
    type LoanFollowUp,
    type LoanTask,
} from '@/lib/loans';
import type { TableFilterField } from '@/lib/table-filter';

interface ClientActivity {
    tasks: LoanTask[];
    call_logs: LoanCallLog[];
    follow_ups: LoanFollowUp[];
}

export default function LoanClientsPage() {
    const { isLoanManager } = useAuth();
    const manager = Boolean(isLoanManager());
    const { clients, isLoading } = useLoanClients();
    const { employees } = useLoanEmployees(manager);
    const [editing, setEditing] = useState<LoanClient | null>(null);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [activityClient, setActivityClient] = useState<LoanClient | null>(null);
    const [activity, setActivity] = useState<ClientActivity | null>(null);
    const [activityLoading, setActivityLoading] = useState(false);
    const [autoAllocateOpen, setAutoAllocateOpen] = useState(false);
    const [importOpen, setImportOpen] = useState(false);
    const [isExporting, setIsExporting] = useState(false);

    const filterFields: TableFilterField[] = [
        { key: 'name', label: 'Client', type: 'text', valueInput: 'select' },
        {
            key: 'assigned_employee_name',
            label: 'Assigned Employee',
            type: 'text',
            valueInput: 'select',
            staticOptions: employees.map((employee) => employee.name),
        },
        {
            key: 'status',
            label: 'Status',
            type: 'text',
            valueInput: 'select',
            staticOptions: ['ACTIVE', 'INACTIVE'],
        },
        {
            key: 'loan_type',
            label: 'Loan Type',
            type: 'text',
            valueInput: 'select',
        },
    ];

    const openClientDialog = (client: LoanClient | null) => {
        setEditing(client);
        setDialogOpen(true);
    };

    const assign = async (client: LoanClient, employeeId: string) => {
        try {
            await loanApi.assignClient(client.id, employeeId || null);
            toast.success(employeeId ? `Client assigned to ${employees.find((item) => item.id === employeeId)?.name ?? 'employee'}` : 'Client unassigned');
            await refreshLoanData();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to assign client');
        }
    };

    const openActivity = async (client: LoanClient) => {
        setActivityClient(client);
        setActivity(null);
        setActivityLoading(true);
        try {
            const data = await loanApi.clientActivity(client.id);
            setActivity({
                tasks: (data.tasks as LoanTask[]) ?? [],
                call_logs: (data.call_logs as LoanCallLog[]) ?? [],
                follow_ups: (data.follow_ups as LoanFollowUp[]) ?? [],
            });
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to load client activity');
        } finally {
            setActivityLoading(false);
        }
    };

    const exportClients = async () => {
        setIsExporting(true);
        try {
            await loanApi.export('clients');
            toast.success('Clients exported');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to export clients');
        } finally {
            setIsExporting(false);
        }
    };

    if (isLoading) return <LoanListSkeleton />;

    const columns = [
        {
            key: 'client_id',
            header: 'Client ID',
            cell: (item: LoanClient) => <span className="font-medium text-foreground">{item.client_id}</span>,
        },
        {
            key: 'name',
            header: 'Client Name',
            cell: (item: LoanClient) => (
                <div>
                    <div className="font-medium">{item.name}</div>
                    {item.email && <div className="text-xs text-muted-foreground">{item.email}</div>}
                </div>
            ),
        },
        { key: 'contact_number', header: 'Contact Number', cell: (item: LoanClient) => item.contact_number },
        { key: 'loan_type', header: 'Loan Type', cell: (item: LoanClient) => item.loan_type || '-' },
        { key: 'loan_status', header: 'Loan Status', cell: (item: LoanClient) => item.loan_status || '-' },
        {
            key: 'assigned_employee_name',
            header: 'Assigned Employee',
            cell: (item: LoanClient) => {
                if (!manager) return item.assigned_employee_name || '-';
                return (
                    <Select
                        value={item.assigned_employee_id ?? '__none__'}
                        onValueChange={(value) => assign(item, value === '__none__' ? '' : value)}
                    >
                        <SelectTrigger className="h-8 w-[150px] text-xs" aria-label={`Assign ${item.name}`}>
                            <SelectValue placeholder="Unassigned" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="__none__">Unassigned</SelectItem>
                            {employees.filter((employee) => employee.status === 'ACTIVE').map((employee) => (
                                <SelectItem key={employee.id} value={employee.id}>{employee.name}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                );
            },
        },
        { key: 'created_at', header: 'Created Date', cell: (item: LoanClient) => formatLoanDate(item.created_at) },
        { key: 'status', header: 'Status', cell: (item: LoanClient) => <LoanBadge value={item.status} /> },
        {
            key: 'activity',
            header: 'Activity',
            cell: (item: LoanClient) => (
                <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1 text-orange-600"
                    onClick={() => openActivity(item)}
                >
                    <Activity className="h-3.5 w-3.5" /> View
                </Button>
            ),
        },
        ...(manager ? [{
            key: 'actions',
            header: 'Actions',
            cell: (item: LoanClient) => (
                <div onClick={(event) => event.stopPropagation()}>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label="Client actions">
                                <MoreVertical className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => openClientDialog(item)}>Edit Client</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => openActivity(item)}>View Activity</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            ),
        }] : []),
    ];

    return (
        <>
            <ListPageShell>
                <DataTable
                    data={clients}
                    columns={columns}
                    searchFields={['client_id', 'name', 'contact_number', 'email']}
                    searchPlaceholder="Search clients..."
                    filterFields={filterFields}
                    emptyMessage={manager ? 'No clients yet' : 'No clients allocated to you'}
                    onAdd={manager ? () => openClientDialog(null) : undefined}
                    addLabel="Add Client"
                    toolbarExtra={manager ? (
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                className={toolbarInlineActionBtn}
                                onClick={() => setAutoAllocateOpen(true)}
                            >
                                <Users className="h-4 w-4" />
                                <ToolbarActionLabel>Auto Allocate</ToolbarActionLabel>
                            </Button>
                            <Button
                                variant="outline"
                                className={toolbarInlineActionBtn}
                                onClick={() => setImportOpen(true)}
                            >
                                <Upload className="h-4 w-4" />
                                <ToolbarActionLabel>Import</ToolbarActionLabel>
                            </Button>
                        </div>
                    ) : undefined}
                    onExport={exportClients}
                    isExporting={isExporting}
                    showSelection={false}
                />
            </ListPageShell>

            {manager && (
                <ClientDialog
                    open={dialogOpen}
                    onOpenChange={setDialogOpen}
                    client={editing}
                    employees={employees}
                />
            )}

            {manager && (
                <AutoAllocateDialog
                    open={autoAllocateOpen}
                    onOpenChange={setAutoAllocateOpen}
                    employees={employees}
                />
            )}

            {manager && (
                <ClientImportDialog
                    open={importOpen}
                    onOpenChange={setImportOpen}
                />
            )}

            <Dialog open={Boolean(activityClient)} onOpenChange={(open) => !open && setActivityClient(null)}>
                <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>{activityClient?.name ?? 'Client'} · Activity</DialogTitle>
                        <DialogDescription>
                            {activityClient?.contact_number ?? '-'} · {activityClient?.loan_type ?? 'Loan type not set'}
                        </DialogDescription>
                    </DialogHeader>
                    {activityLoading && <LoanListSkeleton rows={4} />}
                    {!activityLoading && activity && (
                        <div className="space-y-5">
                            <div>
                                <h3 className="mb-2 text-sm font-semibold">Calls ({activity.call_logs.length})</h3>
                                <div className="space-y-2">
                                    {activity.call_logs.length ? activity.call_logs.slice(0, 10).map((call) => (
                                        <div key={call.id} className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-800">
                                            <span>{formatLoanDateTime(call.call_at)}</span>
                                            <div className="flex items-center gap-2">
                                                <LoanBadge value={call.call_status} />
                                                <LoanBadge value={call.client_response} />
                                            </div>
                                        </div>
                                    )) : <p className="text-sm text-muted-foreground">No calls logged yet.</p>}
                                </div>
                            </div>
                            <div>
                                <h3 className="mb-2 text-sm font-semibold">Tasks ({activity.tasks.length})</h3>
                                <div className="space-y-2">
                                    {activity.tasks.length ? activity.tasks.slice(0, 10).map((task) => (
                                        <div key={task.id} className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-800">
                                            <span>{task.task_type}</span>
                                            <LoanBadge value={task.status} />
                                        </div>
                                    )) : <p className="text-sm text-muted-foreground">No tasks yet.</p>}
                                </div>
                            </div>
                            <div>
                                <h3 className="mb-2 text-sm font-semibold">Follow-ups ({activity.follow_ups.length})</h3>
                                <div className="space-y-2">
                                    {activity.follow_ups.length ? activity.follow_ups.slice(0, 10).map((followUp) => (
                                        <div key={followUp.id} className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-800">
                                            <span>{formatLoanDate(followUp.due_date)}</span>
                                            <LoanBadge value={followUp.status} />
                                        </div>
                                    )) : <p className="text-sm text-muted-foreground">No follow-ups yet.</p>}
                                </div>
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </>
    );
}
