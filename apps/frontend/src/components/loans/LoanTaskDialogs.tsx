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
import { Textarea } from '@/components/ui/textarea';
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
    LOAN_CALL_STATUSES,
    LOAN_CLIENT_RESPONSES,
    LOAN_TASK_PRIORITIES,
    LOAN_TASK_STATUSES,
    loanApi,
    type LoanCallStatus,
    type LoanClient,
    type LoanClientResponse,
    type LoanEmployee,
    type LoanPriority,
    type LoanStatus,
    type LoanTask,
} from '@/lib/loans';
import { refreshLoanData } from '@/hooks/useLoans';
import { formatLoanDateTime, loanLabel } from '@/components/loans/loan-ui';

function toIsoDateTime(date: string | undefined, fallbackHour = 9): string | null {
    if (!date) return null;
    const parsed = new Date(`${date}T${String(fallbackHour).padStart(2, '0')}:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function toDateInput(value: string | null | undefined): string {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function tomorrow(): string {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

interface DialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved?: () => void;
}

export function LogCallDialog({
    open,
    onOpenChange,
    task,
    employee,
    onSaved,
}: DialogProps & { task: LoanTask | null; employee: LoanEmployee | null }) {
    const [callStatus, setCallStatus] = useState<LoanCallStatus>('CONNECTED');
    const [clientResponse, setClientResponse] = useState<LoanClientResponse>('INTERESTED');
    const [followUpRequired, setFollowUpRequired] = useState(false);
    const [followUpDate, setFollowUpDate] = useState<string>(tomorrow());
    const [notes, setNotes] = useState('');
    const [saving, setSaving] = useState(false);
    const [callTime, setCallTime] = useState(() => new Date());

    useEffect(() => {
        if (open) {
            setCallStatus('CONNECTED');
            setClientResponse('INTERESTED');
            setFollowUpRequired(false);
            setFollowUpDate(tomorrow());
            setNotes('');
            setCallTime(new Date());
        }
    }, [open]);

    const submit = async () => {
        if (!task) return;
        if (followUpRequired && !followUpDate) {
            toast.error('Select a follow-up date');
            return;
        }
        setSaving(true);
        try {
            await loanApi.logCall({
                client_id: task.client_id,
                task_id: task.id,
                call_status: callStatus,
                client_response: clientResponse,
                follow_up_required: followUpRequired,
                follow_up_date: followUpRequired ? toIsoDateTime(followUpDate) : null,
                notes: notes.trim() || null,
            });
            toast.success('Call logged successfully');
            await refreshLoanData();
            onSaved?.();
            onOpenChange(false);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to log call');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Log Call</DialogTitle>
                    <DialogDescription>
                        Call ID, employee details, client details and call time are filled automatically.
                    </DialogDescription>
                </DialogHeader>

                <div className="grid gap-4 py-2">
                    <div className="grid grid-cols-2 gap-3 rounded-lg border border-gray-200 bg-muted/40 p-3 text-sm dark:border-gray-800">
                        <ReadonlyField label="Call Log ID" value="Generated on save" />
                        <ReadonlyField label="Call Date & Time" value={formatLoanDateTime(callTime.toISOString())} />
                        <ReadonlyField label="Employee ID" value={employee?.employee_id ?? '-'} />
                        <ReadonlyField label="Employee Name" value={employee?.name ?? '-'} />
                        <ReadonlyField label="Client ID" value={task?.client_id ?? '-'} />
                        <ReadonlyField label="Client Name" value={task?.client_name ?? '-'} />
                    </div>

                    <div className="grid gap-2">
                        <Label>Call Status</Label>
                        <Select value={callStatus} onValueChange={(value) => setCallStatus(value as LoanCallStatus)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {LOAN_CALL_STATUSES.map((item) => (
                                    <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="grid gap-2">
                        <Label>Client Response</Label>
                        <Select value={clientResponse} onValueChange={(value) => setClientResponse(value as LoanClientResponse)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {LOAN_CLIENT_RESPONSES.map((item) => (
                                    <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <label className="flex items-center gap-2 text-sm">
                        <Checkbox
                            checked={followUpRequired}
                            onCheckedChange={(checked) => setFollowUpRequired(checked === true)}
                        />
                        Follow-up Required
                    </label>

                    {followUpRequired && (
                        <div className="grid gap-2">
                            <Label>Follow-up Date</Label>
                            <DatePicker value={followUpDate} onChange={setFollowUpDate} />
                        </div>
                    )}

                    <div className="grid gap-2">
                        <Label htmlFor="loan-call-notes">Notes</Label>
                        <Textarea
                            id="loan-call-notes"
                            value={notes}
                            onChange={(event) => setNotes(event.target.value)}
                            placeholder="Call outcome, documents discussed, next step..."
                            rows={3}
                        />
                    </div>
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
                    <Button onClick={submit} disabled={saving || !task}>
                        {saving ? 'Saving...' : 'Save Call Log'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function ReadonlyField({ label, value }: { label: string; value: string }) {
    return (
        <div className="min-w-0">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="truncate font-medium">{value}</div>
        </div>
    );
}

export function UpdateLoanTaskDialog({
    open,
    onOpenChange,
    task,
    isManager,
    onSaved,
}: DialogProps & { task: LoanTask | null; isManager: boolean }) {
    const [status, setStatus] = useState<LoanStatus>('PENDING');
    const [priority, setPriority] = useState<LoanPriority>('MEDIUM');
    const [dueDate, setDueDate] = useState('');
    const [notes, setNotes] = useState('');
    const [taskType, setTaskType] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!task || !open) return;
        setStatus(task.status);
        setPriority(task.priority);
        setDueDate(toDateInput(task.due_date));
        setNotes(task.notes ?? '');
        setTaskType(task.task_type);
    }, [task, open]);

    const submit = async () => {
        if (!task) return;
        setSaving(true);
        try {
            const payload: Record<string, unknown> = {
                status,
                notes: notes.trim() || null,
                due_date: toIsoDateTime(dueDate),
            };
            if (isManager) {
                payload.priority = priority;
                payload.task_type = taskType.trim() || task.task_type;
            }
            await loanApi.updateTask(task.id, payload);
            toast.success('Task updated');
            await refreshLoanData();
            onSaved?.();
            onOpenChange(false);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to update task');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Update Task {task?.task_id ? `· ${task.task_id}` : ''}</DialogTitle>
                    <DialogDescription>Task ID and assigned employee cannot be changed here.</DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-2">
                    <div className="grid gap-2">
                        <Label>Status</Label>
                        <Select value={status} onValueChange={(value) => setStatus(value as LoanStatus)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {LOAN_TASK_STATUSES.map((item) => (
                                    <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    {isManager && (
                        <>
                            <div className="grid gap-2">
                                <Label>Task Type</Label>
                                <Input value={taskType} onChange={(event) => setTaskType(event.target.value)} />
                            </div>
                            <div className="grid gap-2">
                                <Label>Priority</Label>
                                <Select value={priority} onValueChange={(value) => setPriority(value as LoanPriority)}>
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {LOAN_TASK_PRIORITIES.map((item) => (
                                            <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </>
                    )}
                    <div className="grid gap-2">
                        <Label>Due Date</Label>
                        <DatePicker value={dueDate} onChange={setDueDate} />
                    </div>
                    <div className="grid gap-2">
                        <Label htmlFor="loan-task-notes">Notes</Label>
                        <Textarea
                            id="loan-task-notes"
                            value={notes}
                            onChange={(event) => setNotes(event.target.value)}
                            rows={3}
                        />
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
                    <Button onClick={submit} disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export function ScheduleFollowUpDialog({
    open,
    onOpenChange,
    task,
    onSaved,
}: DialogProps & { task: LoanTask | null }) {
    const [dueDate, setDueDate] = useState<string>(tomorrow());
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (open) {
            setDueDate(tomorrow());
            setReason('');
        }
    }, [open]);

    const submit = async () => {
        if (!task) return;
        if (!dueDate) {
            toast.error('Select a follow-up date');
            return;
        }
        setSaving(true);
        try {
            await loanApi.createFollowUp({
                client_id: task.client_id,
                task_id: task.id,
                due_date: toIsoDateTime(dueDate)!,
                reason: reason.trim() || null,
            });
            toast.success('Follow-up scheduled');
            await refreshLoanData();
            onSaved?.();
            onOpenChange(false);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to schedule follow-up');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Schedule Follow-up</DialogTitle>
                    <DialogDescription>{task?.client_name ?? '-'} · {task?.task_type ?? '-'}</DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-2">
                    <div className="grid gap-2">
                        <Label>Follow-up Date</Label>
                        <DatePicker value={dueDate} onChange={setDueDate} />
                    </div>
                    <div className="grid gap-2">
                        <Label htmlFor="loan-followup-reason">Reason / Notes</Label>
                        <Textarea
                            id="loan-followup-reason"
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            rows={3}
                        />
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
                    <Button onClick={submit} disabled={saving}>{saving ? 'Saving...' : 'Schedule'}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export function AddLoanNoteDialog({
    open,
    onOpenChange,
    task,
    onSaved,
}: DialogProps & { task: LoanTask | null }) {
    const [note, setNote] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (open) setNote('');
    }, [open]);

    const submit = async () => {
        if (!task || !note.trim()) {
            toast.error('Enter a note');
            return;
        }
        setSaving(true);
        try {
            const timestamp = new Date().toLocaleString();
            const updated = [task.notes, `[${timestamp}] ${note.trim()}`].filter(Boolean).join('\n');
            await loanApi.updateTask(task.id, { notes: updated });
            toast.success('Note added');
            await refreshLoanData();
            onSaved?.();
            onOpenChange(false);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to add note');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Add Note</DialogTitle>
                    <DialogDescription>{task?.client_name ?? '-'} · {task?.task_id ?? '-'}</DialogDescription>
                </DialogHeader>
                <div className="grid gap-2 py-2">
                    <Label htmlFor="loan-note">Note</Label>
                    <Textarea
                        id="loan-note"
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        rows={4}
                        placeholder="Add context for the next call..."
                    />
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
                    <Button onClick={submit} disabled={saving}>{saving ? 'Saving...' : 'Add Note'}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export function CreateLoanTaskDialog({
    open,
    onOpenChange,
    clients,
    employees,
    defaultClientId,
    onSaved,
}: DialogProps & {
    clients: LoanClient[];
    employees: LoanEmployee[];
    defaultClientId?: string;
}) {
    const [clientId, setClientId] = useState('');
    const [employeeId, setEmployeeId] = useState('');
    const [taskType, setTaskType] = useState('Initial Contact');
    const [dueDate, setDueDate] = useState('');
    const [priority, setPriority] = useState<LoanPriority>('MEDIUM');
    const [notes, setNotes] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!open) return;
        const firstClientId = defaultClientId || clients[0]?.id || '';
        setClientId(firstClientId);
        const selectedClient = clients.find((client) => client.id === firstClientId);
        const assigned = employees.find((employee) => employee.id === selectedClient?.assigned_employee_id);
        setEmployeeId(assigned?.id ?? employees.find((employee) => employee.status === 'ACTIVE')?.id ?? '');
        setTaskType('Initial Contact');
        setDueDate('');
        setPriority('MEDIUM');
        setNotes('');
    }, [open, clients, employees, defaultClientId]);

    const submit = async () => {
        if (!clientId || !employeeId || !taskType.trim()) {
            toast.error('Select a client, employee and task type');
            return;
        }
        setSaving(true);
        try {
            await loanApi.createTask({
                client_id: clientId,
                employee_id: employeeId,
                task_type: taskType.trim(),
                due_date: toIsoDateTime(dueDate),
                priority,
                status: 'PENDING',
                notes: notes.trim() || null,
            });
            toast.success('Task created');
            await refreshLoanData();
            onSaved?.();
            onOpenChange(false);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Failed to create task');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>New Loan Task</DialogTitle>
                    <DialogDescription>Task ID and assignment date are generated automatically.</DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-2">
                    <div className="grid gap-2">
                        <Label>Client</Label>
                        <Select value={clientId} onValueChange={setClientId}>
                            <SelectTrigger><SelectValue placeholder="Select client" /></SelectTrigger>
                            <SelectContent>
                                {clients.map((client) => (
                                    <SelectItem key={client.id} value={client.id}>{client.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="grid gap-2">
                        <Label>Employee</Label>
                        <Select value={employeeId} onValueChange={setEmployeeId}>
                            <SelectTrigger><SelectValue placeholder="Select employee" /></SelectTrigger>
                            <SelectContent>
                                {employees.map((employee) => (
                                    <SelectItem key={employee.id} value={employee.id}>
                                        {employee.name} · {loanLabel(employee.status)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="grid gap-2">
                        <Label htmlFor="loan-task-type">Task Type</Label>
                        <Input
                            id="loan-task-type"
                            value={taskType}
                            onChange={(event) => setTaskType(event.target.value)}
                            placeholder="Initial Contact"
                        />
                    </div>
                    <div className="grid gap-2">
                        <Label>Due Date</Label>
                        <DatePicker value={dueDate} onChange={setDueDate} />
                    </div>
                    <div className="grid gap-2">
                        <Label>Priority</Label>
                        <Select value={priority} onValueChange={(value) => setPriority(value as LoanPriority)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {LOAN_TASK_PRIORITIES.map((item) => (
                                    <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="grid gap-2">
                        <Label htmlFor="new-loan-task-notes">Notes</Label>
                        <Textarea
                            id="new-loan-task-notes"
                            value={notes}
                            onChange={(event) => setNotes(event.target.value)}
                            rows={3}
                        />
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
                    <Button onClick={submit} disabled={saving}>{saving ? 'Creating...' : 'Create Task'}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
