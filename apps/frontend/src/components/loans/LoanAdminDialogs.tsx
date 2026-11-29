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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    loanApi,
    type LoanClient,
    type LoanEmployee,
} from '@/lib/loans';
import { refreshLoanData } from '@/hooks/useLoans';
import { useSettings } from '@/hooks/useSettings';

interface DialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved?: () => void;
}

export function EmployeeDialog({
    open,
    onOpenChange,
    employee,
    canManageManagers,
    onSaved,
}: DialogProps & {
    employee: LoanEmployee | null;
    canManageManagers: boolean;
}) {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');
    const [password, setPassword] = useState('');
    const [role, setRole] = useState<'USER' | 'HR'>('USER');
    const [dailyTarget, setDailyTarget] = useState('24');
    const [status, setStatus] = useState('ACTIVE');
    const [saving, setSaving] = useState(false);
    const editing = Boolean(employee);
    const { settings: loanSettings } = useSettings('loan');
    const minCalls = Number(loanSettings.min_daily_calls ?? 24) || 24;
    const maxCalls = Number(loanSettings.max_daily_calls ?? 36) || 36;
    const defaultCalls = Number(loanSettings.default_daily_calls ?? 24) || 24;

    useEffect(() => {
        if (!open) return;
        setName(employee?.name ?? '');
        setEmail(employee?.email ?? '');
        setPhone(employee?.phone ?? '');
        setPassword('');
        setRole(employee?.role === 'HR' ? 'HR' : 'USER');
        setDailyTarget(String(employee?.daily_target ?? defaultCalls));
        setStatus(employee?.status ?? 'ACTIVE');
    }, [open, employee, defaultCalls]);

    const submit = async () => {
        if (!name.trim() || !email.trim()) {
            toast.error('Name and email are required');
            return;
        }
        const target = Number(dailyTarget);
        if (!Number.isInteger(target) || target < minCalls || target > maxCalls) {
            toast.error(`Daily target must be between ${minCalls} and ${maxCalls}`);
            return;
        }
        setSaving(true);
        try {
            if (editing && employee) {
                await loanApi.updateEmployee(employee.id, {
                    name: name.trim(),
                    phone: phone.trim() || null,
                    role: canManageManagers ? role : undefined,
                    status,
                    daily_target: target,
                });
                toast.success('Employee updated');
            } else {
                await loanApi.createEmployee({
                    name: name.trim(),
                    email: email.trim().toLowerCase(),
                    phone: phone.trim() || undefined,
                    password: password.trim() || undefined,
                    role,
                    daily_target: target,
                });
                toast.success('Employee created');
            }
            await refreshLoanData();
            onSaved?.();
            onOpenChange(false);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to save employee');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{editing ? 'Edit Employee' : 'New Employee'}</DialogTitle>
                    <DialogDescription>
                        Employee ID and date joined are generated automatically. New accounts can log in with the password you set, or a generated temporary password.
                    </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-2">
                    <div className="grid gap-2">
                        <Label htmlFor="loan-employee-name">Employee Name</Label>
                        <Input id="loan-employee-name" value={name} onChange={(event) => setName(event.target.value)} />
                    </div>
                    <div className="grid gap-2">
                        <Label htmlFor="loan-employee-email">Email</Label>
                        <Input
                            id="loan-employee-email"
                            type="email"
                            value={email}
                            disabled={editing}
                            onChange={(event) => setEmail(event.target.value)}
                        />
                    </div>
                    <div className="grid gap-2">
                        <Label htmlFor="loan-employee-phone">Phone</Label>
                        <Input id="loan-employee-phone" value={phone} onChange={(event) => setPhone(event.target.value)} />
                    </div>
                    {!editing && (
                        <div className="grid gap-2">
                            <Label htmlFor="loan-employee-password">Temporary password (optional)</Label>
                            <Input
                                id="loan-employee-password"
                                type="password"
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                placeholder="Leave blank to generate one"
                            />
                        </div>
                    )}
                    <div className="grid gap-2">
                        <Label>Role</Label>
                        <Select
                            value={role}
                            onValueChange={(value) => setRole(value as 'USER' | 'HR')}
                            disabled={!canManageManagers}
                        >
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="USER">Employee</SelectItem>
                                <SelectItem value="HR">Manager</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="grid gap-2">
                        <Label htmlFor="loan-employee-target">Daily Call Target</Label>
                        <Input
                            id="loan-employee-target"
                            type="number"
                            min={minCalls}
                            max={maxCalls}
                            value={dailyTarget}
                            onChange={(event) => setDailyTarget(event.target.value)}
                        />
                        <p className="text-xs text-muted-foreground">
                            Allowed range: {minCalls}–{maxCalls} calls per day
                        </p>
                    </div>
                    {editing && (
                        <div className="grid gap-2">
                            <Label>Status</Label>
                            <Select value={status} onValueChange={setStatus}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="ACTIVE">Active</SelectItem>
                                    <SelectItem value="INACTIVE">Inactive</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
                    <Button onClick={submit} disabled={saving}>{saving ? 'Saving...' : 'Save Employee'}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export function ClientDialog({
    open,
    onOpenChange,
    client,
    employees,
    onSaved,
}: DialogProps & {
    client: LoanClient | null;
    employees: LoanEmployee[];
}) {
    const [name, setName] = useState('');
    const [contactNumber, setContactNumber] = useState('');
    const [email, setEmail] = useState('');
    const [loanType, setLoanType] = useState('');
    const [loanStatus, setLoanStatus] = useState('');
    const [assignedEmployeeId, setAssignedEmployeeId] = useState('');
    const [status, setStatus] = useState('ACTIVE');
    const [saving, setSaving] = useState(false);
    const editing = Boolean(client);

    useEffect(() => {
        if (!open) return;
        setName(client?.name ?? '');
        setContactNumber(client?.contact_number ?? '');
        setEmail(client?.email ?? '');
        setLoanType(client?.loan_type ?? '');
        setLoanStatus(client?.loan_status ?? '');
        setAssignedEmployeeId(client?.assigned_employee_id ?? '');
        setStatus(client?.status ?? 'ACTIVE');
    }, [open, client]);

    const submit = async () => {
        if (!name.trim() || !contactNumber.trim()) {
            toast.error('Client name and contact number are required');
            return;
        }
        setSaving(true);
        try {
            const payload = {
                name: name.trim(),
                contact_number: contactNumber.trim(),
                email: email.trim() || null,
                loan_type: loanType.trim() || null,
                loan_status: loanStatus.trim() || null,
                status,
            };
            if (editing && client) {
                await loanApi.updateClient(client.id, payload);
                toast.success('Client updated');
            } else {
                await loanApi.createClient({
                    ...payload,
                    assigned_employee_id: assignedEmployeeId || null,
                });
                toast.success('Client created');
            }
            await refreshLoanData();
            onSaved?.();
            onOpenChange(false);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to save client');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>{editing ? 'Edit Client' : 'New Loan Client'}</DialogTitle>
                    <DialogDescription>Client ID and created date are generated automatically.</DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-2">
                    <div className="grid gap-2">
                        <Label htmlFor="loan-client-name">Client Name</Label>
                        <Input id="loan-client-name" value={name} onChange={(event) => setName(event.target.value)} />
                    </div>
                    <div className="grid gap-2">
                        <Label htmlFor="loan-client-contact">Contact Number</Label>
                        <Input
                            id="loan-client-contact"
                            value={contactNumber}
                            onChange={(event) => setContactNumber(event.target.value)}
                        />
                    </div>
                    <div className="grid gap-2">
                        <Label htmlFor="loan-client-email">Email</Label>
                        <Input
                            id="loan-client-email"
                            type="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="grid gap-2">
                            <Label htmlFor="loan-client-loan-type">Loan Type</Label>
                            <Input
                                id="loan-client-loan-type"
                                value={loanType}
                                onChange={(event) => setLoanType(event.target.value)}
                                placeholder="Personal / Home / Business"
                            />
                        </div>
                        <div className="grid gap-2">
                            <Label htmlFor="loan-client-loan-status">Loan Status</Label>
                            <Input
                                id="loan-client-loan-status"
                                value={loanStatus}
                                onChange={(event) => setLoanStatus(event.target.value)}
                                placeholder="New / In Review"
                            />
                        </div>
                    </div>
                    {!editing && (
                        <div className="grid gap-2">
                            <Label>Assign Employee</Label>
                            <Select
                                value={assignedEmployeeId || '__none__'}
                                onValueChange={(value) => setAssignedEmployeeId(value === '__none__' ? '' : value)}
                            >
                                <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="__none__">Unassigned</SelectItem>
                                    {employees.map((employee) => (
                                        <SelectItem key={employee.id} value={employee.id}>{employee.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                    <div className="grid gap-2">
                        <Label>Status</Label>
                        <Select value={status} onValueChange={setStatus}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ACTIVE">Active</SelectItem>
                                <SelectItem value="INACTIVE">Inactive</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
                    <Button onClick={submit} disabled={saving}>{saving ? 'Saving...' : 'Save Client'}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
