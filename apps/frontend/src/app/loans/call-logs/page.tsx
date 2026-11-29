'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { DataTable } from '@/components/data/DataTable';
import { ListPageShell } from '@/components/data/ListPageShell';
import {
    LoanBadge,
    LoanListSkeleton,
    formatLoanDate,
    formatLoanDateTime,
} from '@/components/loans/loan-ui';
import { useAuth } from '@/contexts/AuthContext';
import { useLoanCallLogs, useLoanEmployees } from '@/hooks/useLoans';
import { LOAN_CALL_STATUSES, loanApi, type LoanCallLog } from '@/lib/loans';
import type { TableFilterField } from '@/lib/table-filter';

export default function LoanCallLogsPage() {
    const { isLoanManager } = useAuth();
    const manager = Boolean(isLoanManager());
    const { callLogs, isLoading } = useLoanCallLogs();
    const { employees } = useLoanEmployees(manager);
    const [isExporting, setIsExporting] = useState(false);

    const filterFields: TableFilterField[] = [
        {
            key: 'employee_name',
            label: 'Employee',
            type: 'text',
            valueInput: 'select',
            staticOptions: employees.map((employee) => employee.name),
        },
        { key: 'call_at', label: 'Date', type: 'date', valueInput: 'date' },
        {
            key: 'call_status',
            label: 'Call Status',
            type: 'text',
            valueInput: 'select',
            staticOptions: LOAN_CALL_STATUSES.map((item) => item.value),
        },
        {
            key: 'follow_up_required',
            label: 'Follow-up',
            type: 'text',
            valueInput: 'select',
            staticOptions: ['Yes', 'No'],
            getValue: (item) => (item.follow_up_required ? 'Yes' : 'No'),
        },
        {
            key: 'client_name',
            label: 'Client',
            type: 'text',
            valueInput: 'select',
        },
    ];

    const exportCallLogs = async () => {
        setIsExporting(true);
        try {
            await loanApi.export('call-logs');
            toast.success('Call logs exported');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to export call logs');
        } finally {
            setIsExporting(false);
        }
    };

    if (isLoading) return <LoanListSkeleton />;

    const columns = [
        {
            key: 'call_log_id',
            header: 'Call Log ID',
            cell: (item: LoanCallLog) => <span className="font-medium text-foreground">{item.call_log_id}</span>,
        },
        {
            key: 'client_name',
            header: 'Client',
            cell: (item: LoanCallLog) => (
                <div className="max-w-[180px]">
                    <div className="truncate font-medium">{item.client_name}</div>
                    <div className="truncate text-xs text-muted-foreground">{item.client_id}</div>
                </div>
            ),
        },
        { key: 'employee_name', header: 'Employee', cell: (item: LoanCallLog) => item.employee_name },
        {
            key: 'call_at',
            header: 'Call Date & Time',
            cell: (item: LoanCallLog) => formatLoanDateTime(item.call_at),
        },
        { key: 'call_status', header: 'Call Status', cell: (item: LoanCallLog) => <LoanBadge value={item.call_status} /> },
        {
            key: 'client_response',
            header: 'Client Response',
            cell: (item: LoanCallLog) => <LoanBadge value={item.client_response} />,
        },
        {
            key: 'follow_up_date',
            header: 'Follow-up Date',
            cell: (item: LoanCallLog) => (
                <span className={item.follow_up_required ? 'font-medium text-orange-600 dark:text-orange-400' : 'text-muted-foreground'}>
                    {formatLoanDate(item.follow_up_date)}
                </span>
            ),
        },
        {
            key: 'notes',
            header: 'Notes',
            className: 'max-w-[240px]',
            cell: (item: LoanCallLog) => (
                <span className="block max-w-[240px] truncate text-muted-foreground" title={item.notes ?? undefined}>
                    {item.notes || '-'}
                </span>
            ),
        },
    ];

    return (
        <ListPageShell>
            <DataTable
                data={callLogs}
                columns={columns}
                searchFields={['call_log_id', 'client_name', 'employee_name', 'notes']}
                searchPlaceholder="Search call logs..."
                filterFields={filterFields}
                emptyMessage="No call logs yet"
                onExport={exportCallLogs}
                isExporting={isExporting}
                showSelection={false}
            />
        </ListPageShell>
    );
}
