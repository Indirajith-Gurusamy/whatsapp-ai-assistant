'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { DatePicker } from '@/components/ui/date-picker';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    loanApi,
    type AutoAllocateResult,
    type ClientImportResult,
    type LoanEmployee,
    type LoanPriority,
} from '@/lib/loans';
import { refreshLoanData } from '@/hooks/useLoans';
import { useSettings } from '@/hooks/useSettings';

function todayIso(): string {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

interface AutoAllocateDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    employees: LoanEmployee[];
    onSaved?: () => void;
}

export function AutoAllocateDialog({
    open,
    onOpenChange,
    employees,
    onSaved,
}: AutoAllocateDialogProps) {
    const { settings: loanSettings } = useSettings('loan');
    const minCalls = Number(loanSettings.min_daily_calls ?? 24) || 24;
    const maxCalls = Number(loanSettings.max_daily_calls ?? 36) || 36;

    const [dueDate, setDueDate] = useState(todayIso);
    const [selectedEmployees, setSelectedEmployees] = useState<string[]>([]);
    const [targetText, setTargetText] = useState('');
    const [taskType, setTaskType] = useState('Call Client');
    const [priority, setPriority] = useState<LoanPriority>('MEDIUM');
    const [saving, setSaving] = useState(false);
    const [result, setResult] = useState<AutoAllocateResult | null>(null);

    useEffect(() => {
        if (!open) return;
        setDueDate(todayIso());
        setSelectedEmployees([]);
        setTargetText('');
        setTaskType('Call Client');
        setPriority('MEDIUM');
        setResult(null);
    }, [open]);

    const activeEmployees = employees.filter((employee) => employee.status === 'ACTIVE');

    const toggleEmployee = (employeeId: string, checked: boolean) => {
        setSelectedEmployees((current) =>
            checked
                ? Array.from(new Set([...current, employeeId]))
                : current.filter((id) => id !== employeeId)
        );
    };

    const submit = async () => {
        const target = targetText.trim() ? Number(targetText) : undefined;
        if (target !== undefined && (!Number.isInteger(target) || target < minCalls || target > maxCalls)) {
            toast.error(`Calls per employee must be between ${minCalls} and ${maxCalls}`);
            return;
        }
        setSaving(true);
        try {
            const response = await loanApi.autoAllocateClients({
                due_date: dueDate,
                employee_ids: selectedEmployees.length ? selectedEmployees : undefined,
                target_per_employee: target,
                task_type: taskType.trim() || 'Call Client',
                priority,
            });
            setResult(response);
            toast.success(`Allocated ${response.allocated} client(s)`);
            await refreshLoanData();
            onSaved?.();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to allocate clients');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Auto Allocate Clients</DialogTitle>
                    <DialogDescription>
                        Assign unallocated clients to employees and create a task for each one.
                        Employees without a selection are included automatically.
                    </DialogDescription>
                </DialogHeader>

                <div className="grid gap-4 py-2">
                    <div className="grid grid-cols-2 gap-3">
                        <div className="grid gap-2">
                            <Label>Due Date</Label>
                            <DatePicker value={dueDate} onChange={setDueDate} />
                        </div>
                        <div className="grid gap-2">
                            <Label htmlFor="loan-allocate-target">Calls per Employee</Label>
                            <Input
                                id="loan-allocate-target"
                                type="number"
                                min={minCalls}
                                max={maxCalls}
                                placeholder={`Default (${minCalls}–${maxCalls})`}
                                value={targetText}
                                onChange={(event) => setTargetText(event.target.value)}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div className="grid gap-2">
                            <Label htmlFor="loan-allocate-task-type">Task Type</Label>
                            <Input
                                id="loan-allocate-task-type"
                                value={taskType}
                                onChange={(event) => setTaskType(event.target.value)}
                            />
                        </div>
                        <div className="grid gap-2">
                            <Label>Priority</Label>
                            <Select value={priority} onValueChange={(value) => setPriority(value as LoanPriority)}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="LOW">Low</SelectItem>
                                    <SelectItem value="MEDIUM">Medium</SelectItem>
                                    <SelectItem value="HIGH">High</SelectItem>
                                    <SelectItem value="URGENT">Urgent</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="grid gap-2">
                        <Label>Employees</Label>
                        <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border border-gray-200 p-3 dark:border-gray-800">
                            {activeEmployees.length ? activeEmployees.map((employee) => (
                                <label key={employee.id} className="flex items-center justify-between gap-3 text-sm">
                                    <span className="flex items-center gap-2">
                                        <Checkbox
                                            checked={selectedEmployees.includes(employee.id)}
                                            onCheckedChange={(checked) => toggleEmployee(employee.id, checked === true)}
                                        />
                                        <span>{employee.name}</span>
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                        Target: {employee.daily_target}
                                    </span>
                                </label>
                            )) : (
                                <p className="text-sm text-muted-foreground">No active employees yet.</p>
                            )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Leave all unchecked to allocate across every active employee.
                        </p>
                    </div>

                    {result && (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm dark:border-emerald-900 dark:bg-emerald-950/30">
                            <p className="font-medium">Allocated {result.allocated} client(s)</p>
                            <p className="text-muted-foreground">
                                {result.unallocated_remaining} unallocated client(s) remaining.
                            </p>
                            <ul className="mt-2 space-y-1">
                                {result.employees.map((item) => (
                                    <li key={item.employee_id}>
                                        {item.employee_name}: {item.allocated}/{item.target}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Close</Button>
                    <Button onClick={submit} disabled={saving || !activeEmployees.length}>
                        {saving ? 'Allocating...' : 'Auto Allocate'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

interface ClientImportDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved?: () => void;
}

export function ClientImportDialog({
    open,
    onOpenChange,
    onSaved,
}: ClientImportDialogProps) {
    const [file, setFile] = useState<File | null>(null);
    const [saving, setSaving] = useState(false);
    const [result, setResult] = useState<ClientImportResult | null>(null);

    useEffect(() => {
        if (!open) return;
        setFile(null);
        setResult(null);
    }, [open]);

    const submit = async () => {
        if (!file) {
            toast.error('Choose a CSV or XLSX file first');
            return;
        }
        setSaving(true);
        try {
            const response = await loanApi.importClients(file);
            setResult(response);
            toast.success(`Imported ${response.created} client(s)`);
            await refreshLoanData();
            onSaved?.();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to import clients');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Import Clients</DialogTitle>
                    <DialogDescription>
                        Upload a CSV or XLSX file. Required columns are Client Name and Contact Number.
                        Optional columns: Email, Loan Type, Loan Status, Status.
                    </DialogDescription>
                </DialogHeader>

                <div className="grid gap-4 py-2">
                    <div className="grid gap-2">
                        <Label htmlFor="loan-client-import">Client File</Label>
                        <Input
                            id="loan-client-import"
                            type="file"
                            accept=".csv,.xlsx"
                            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                        />
                        <p className="text-xs text-muted-foreground">
                            Maximum size: 5 MB. Duplicate contact numbers are skipped.
                        </p>
                    </div>

                    {result && (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm dark:border-emerald-900 dark:bg-emerald-950/30">
                            <p className="font-medium">
                                {result.created} created · {result.skipped} skipped · {result.total_rows} rows
                            </p>
                            {result.errors.length > 0 && (
                                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                                    {result.errors.map((error, index) => <li key={index}>{error}</li>)}
                                </ul>
                            )}
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Close</Button>
                    <Button onClick={submit} disabled={saving || !file}>
                        {saving ? 'Importing...' : 'Import Clients'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
