"""Schemas for the loan processing module.

System-generated identifiers and timestamps are output-only. Request models
intentionally omit them so an employee can never submit an ID or a timestamp.
"""
from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class LoanEmployeeOut(BaseModel):
    id: str
    employee_id: str
    user_id: int
    name: str
    email: str
    phone: Optional[str] = None
    role: str
    status: str
    daily_target: int
    date_joined: datetime
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class LoanEmployeeListResponse(BaseModel):
    employees: List[LoanEmployeeOut]
    total: int


class LoanClientOut(BaseModel):
    id: str
    client_id: str
    name: str
    contact_number: str
    email: Optional[str] = None
    loan_type: Optional[str] = None
    loan_status: Optional[str] = None
    assigned_employee_id: Optional[str] = None
    assigned_employee_name: Optional[str] = None
    status: str
    task_count: int = 0
    call_count: int = 0
    created_by: Optional[str] = None
    updated_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class LoanClientListResponse(BaseModel):
    clients: List[LoanClientOut]
    total: int


class LoanTaskOut(BaseModel):
    id: str
    task_id: str
    client_id: str
    client_name: str
    employee_id: str
    employee_name: str
    task_type: str
    due_date: Optional[datetime] = None
    priority: str
    status: str
    notes: Optional[str] = None
    assigned_date: datetime
    last_call_at: Optional[datetime] = None
    follow_up_date: Optional[datetime] = None
    created_by: Optional[str] = None
    updated_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class LoanTaskListResponse(BaseModel):
    tasks: List[LoanTaskOut]
    total: int


class LoanCallLogOut(BaseModel):
    id: str
    call_log_id: str
    employee_id: str
    employee_name: str
    client_id: str
    client_name: str
    task_id: Optional[str] = None
    call_at: datetime
    call_status: str
    client_response: str
    follow_up_required: bool
    follow_up_date: Optional[datetime] = None
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class LoanCallLogListResponse(BaseModel):
    call_logs: List[LoanCallLogOut]
    total: int


class LoanFollowUpOut(BaseModel):
    id: str
    follow_up_id: str
    client_id: str
    client_name: str
    employee_id: str
    employee_name: str
    call_log_id: Optional[str] = None
    original_call_at: Optional[datetime] = None
    due_date: datetime
    reason: Optional[str] = None
    status: str
    completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class LoanFollowUpListResponse(BaseModel):
    follow_ups: List[LoanFollowUpOut]
    total: int


class CreateLoanEmployeeRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    email: str = Field(..., min_length=3, max_length=255)
    phone: Optional[str] = Field(None, max_length=50)
    password: Optional[str] = Field(None, min_length=8, max_length=255)
    role: str = "LOAN_AGENT"
    daily_target: int = Field(24, ge=1, le=500)


class UpdateLoanEmployeeRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    phone: Optional[str] = Field(None, max_length=50)
    role: Optional[str] = None
    status: Optional[str] = None
    daily_target: Optional[int] = Field(None, ge=1, le=500)


class CreateLoanClientRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    contact_number: str = Field(..., min_length=1, max_length=50)
    email: Optional[str] = Field(None, max_length=255)
    loan_type: Optional[str] = Field(None, max_length=100)
    loan_status: Optional[str] = Field(None, max_length=50)
    assigned_employee_id: Optional[str] = None
    status: str = "ACTIVE"


class UpdateLoanClientRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    contact_number: Optional[str] = Field(None, min_length=1, max_length=50)
    email: Optional[str] = Field(None, max_length=255)
    loan_type: Optional[str] = Field(None, max_length=100)
    loan_status: Optional[str] = Field(None, max_length=50)
    status: Optional[str] = None


class AssignLoanClientRequest(BaseModel):
    employee_id: Optional[str] = None


class AutoAllocateClientsRequest(BaseModel):
    due_date: Optional[datetime] = None
    employee_ids: Optional[List[str]] = None
    target_per_employee: Optional[int] = Field(None, ge=1, le=500)
    task_type: str = Field("Call Client", min_length=1, max_length=100)
    priority: str = "MEDIUM"
    notes: Optional[str] = None


class ClientImportResponse(BaseModel):
    total_rows: int
    created: int
    skipped: int
    errors: List[str] = []


class CreateLoanTaskRequest(BaseModel):
    client_id: str
    employee_id: str
    task_type: str = Field(..., min_length=1, max_length=100)
    due_date: Optional[datetime] = None
    priority: str = "MEDIUM"
    status: str = "PENDING"
    notes: Optional[str] = None


class UpdateLoanTaskRequest(BaseModel):
    task_type: Optional[str] = Field(None, max_length=100)
    due_date: Optional[datetime] = None
    priority: Optional[str] = None
    status: Optional[str] = None
    notes: Optional[str] = None
    employee_id: Optional[str] = None


class CreateLoanCallLogRequest(BaseModel):
    client_id: str
    task_id: Optional[str] = None
    call_status: str
    client_response: str
    follow_up_required: bool = False
    follow_up_date: Optional[datetime] = None
    notes: Optional[str] = None


class CreateLoanFollowUpRequest(BaseModel):
    client_id: str
    task_id: Optional[str] = None
    call_log_id: Optional[str] = None
    employee_id: Optional[str] = None  # Manager-only; employees are inferred from the token
    due_date: datetime
    reason: Optional[str] = None


class UpdateLoanFollowUpRequest(BaseModel):
    status: Optional[str] = None
    due_date: Optional[datetime] = None
    reason: Optional[str] = None


class LoanMessageResponse(BaseModel):
    message: str
    id: Optional[str] = None


class LoanDashboardResponse(BaseModel):
    metrics: Dict[str, Any]
    employees: List[Dict[str, Any]] = []
    items: List[Dict[str, Any]] = []
