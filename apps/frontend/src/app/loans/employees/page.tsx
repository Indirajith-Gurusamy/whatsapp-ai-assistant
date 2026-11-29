'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { MoreVertical } from 'lucide-react';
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
import { LoanAccessDenied, LoanBadge, LoanListSkeleton, formatLoanDate } from '@/components/loans/loan-ui';
import { EmployeeDialog } from '@/components/loans/LoanAdminDialogs';
import { useAuth } from '@/contexts/AuthContext';
import { useLoanEmployees, refreshLoanData } from '@/hooks/useLoans';
import { loanApi, type LoanEmployee } from '@/lib/loans';
import type { TableFilterField } from '@/lib/table-filter';

export default function LoanEmployeesPage() {
    const { isAdminOrHR, isAdmin, isLoading: authLoading } = useAuth();
    const { employees, isLoading } = useLoanEmployees(Boolean(isAdminOrHR()));
    const [editing, setEditing] = useState<LoanEmployee | null>(null);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [savingId, setSavingId] = useState<string | null>(null);

    const filterFields: TableFilterField[] = [
        { key: 'name', label: 'Employee', type: 'text', valueInput: 'select' },
        { key: 'role', label: 'Role', type: 'text', valueInput: 'select', staticOptions: ['USER', 'HR', 'ADMIN'] },
        { key: 'status', label: 'Status', type: 'text', valueInput: 'select', staticOptions: ['ACTIVE', 'INACTIVE'] },
        { key: 'date_joined', label: 'Date Joined', type: 'date', valueInput: 'date' },
        { key: 'daily_target', label: 'Daily Target', type: 'number', valueInput: 'text' },
    ];

    const toggleStatus = async (employee: LoanEmployee) => {
        const nextStatus = employee.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
        setSavingId(employee.id);
        try {
            await loanApi.updateEmployee(employee.id, { status: nextStatus });
            toast.success(`${employee.name} ${nextStatus === 'ACTIVE' ? 'activated' : 'deactivated'}`);
            await refreshLoanData();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to update employee status');
        } finally {
            setSavingId(null);
        }
    };

    if (authLoading) return <LoanListSkeleton />;
    if (!isAdminOrHR()) return <LoanAccessDenied message="Only managers and admins can manage employees." />;
    if (isLoading) return <LoanListSkeleton />;

    const columns = [
        {
            key: 'employee_id',
            header: 'Employee ID',
            cell: (item: LoanEmployee) => <span className="font-medium text-foreground">{item.employee_id}</span>,
        },
        {
            key: 'name',
            header: 'Employee Name',
            cell: (item: LoanEmployee) => (
                <div>
                    <div className="font-medium">{item.name}</div>
                    <div className="text-xs text-muted-foreground">{item.email}</div>
                </div>
            ),
        },
        { key: 'phone', header: 'Phone', cell: (item: LoanEmployee) => item.phone || '-' },
        {
            key: 'role',
            header: 'Role',
            cell: (item: LoanEmployee) => (
                <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-800 dark:bg-gray-800 dark:text-gray-300">
                    {item.role === 'HR' ? 'Manager' : item.role === 'ADMIN' ? 'Admin' : 'Employee'}
                </span>
            ),
        },
        {
            key: 'daily_target',
            header: 'Daily Target',
            cell: (item: LoanEmployee) => <span className="font-medium">{item.daily_target}</span>,
        },
        { key: 'date_joined', header: 'Date Joined', cell: (item: LoanEmployee) => formatLoanDate(item.date_joined) },
        { key: 'status', header: 'Status', cell: (item: LoanEmployee) => <LoanBadge value={item.status} /> },
        {
            key: 'actions',
            header: 'Actions',
            cell: (item: LoanEmployee) => (
                <div onClick={(event) => event.stopPropagation()}>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label="Employee actions">
                                <MoreVertical className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => { setEditing(item); setDialogOpen(true); }}>Edit Employee</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem disabled={savingId === item.id} onClick={() => toggleStatus(item)}>
                                {item.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            ),
        },
    ];

    return (
        <>
            <ListPageShell>
                <DataTable
                    data={employees}
                    columns={columns}
                    searchFields={['employee_id', 'name', 'email', 'phone']}
                    searchPlaceholder="Search employees..."
                    filterFields={filterFields}
                    emptyMessage="No employees yet"
                    onAdd={() => { setEditing(null); setDialogOpen(true); }}
                    addLabel="Add Employee"
                    showSelection={false}
                />
            </ListPageShell>

            <EmployeeDialog
                open={dialogOpen}
                onOpenChange={setDialogOpen}
                employee={editing}
                canManageManagers={Boolean(isAdmin())}
            />
        </>
    );
}
