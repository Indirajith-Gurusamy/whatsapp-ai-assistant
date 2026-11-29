"""Loan processing API routes.

All routes reuse the existing JWT dependencies and role checks. System-generated
IDs and timestamps are never accepted from request bodies.
"""
from datetime import datetime
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status

from app.modules.auth.dependencies import get_current_user, require_role
from app.modules.loan.schemas import (
    AssignLoanClientRequest,
    AutoAllocateClientsRequest,
    ClientImportResponse,
    CreateLoanCallLogRequest,
    CreateLoanClientRequest,
    CreateLoanEmployeeRequest,
    CreateLoanFollowUpRequest,
    CreateLoanTaskRequest,
    LoanCallLogListResponse,
    LoanClientListResponse,
    LoanDashboardResponse,
    LoanEmployeeListResponse,
    LoanFollowUpListResponse,
    LoanTaskListResponse,
    UpdateLoanClientRequest,
    UpdateLoanEmployeeRequest,
    UpdateLoanFollowUpRequest,
    UpdateLoanTaskRequest,
)
from app.modules.loan.service import LoanService

MANAGER_ROLES = ["ADMIN", "MANAGER"]

router = APIRouter(prefix="/loan", tags=["Loan Processing"])


@router.get("/me", response_model=Dict[str, Any])
async def loan_me(current_user=Depends(get_current_user)):
    """Return the current user's loan employee profile and role context."""
    return await LoanService.get_context(current_user)


@router.get("/dashboard", response_model=LoanDashboardResponse)
async def loan_dashboard(current_user=Depends(get_current_user)):
    """Role-aware dashboard: employee metrics or manager overview."""
    return await LoanService.dashboard(current_user)


@router.get("/reports", response_model=LoanDashboardResponse)
async def loan_reports(current_user=Depends(require_role(MANAGER_ROLES))):
    """Manager/admin reports with call breakdowns."""
    return await LoanService.reports(current_user)


@router.get("/export")
async def loan_export(
    export_type: str = Query(..., pattern="^(clients|tasks|call-logs|follow-ups)$"),
    current_user=Depends(get_current_user),
):
    """CSV export for the current role's visible records."""
    return await LoanService.export_data(export_type, current_user)


# ---------------------------------------------------------------------------
# Employees
# ---------------------------------------------------------------------------

@router.get("/employees", response_model=LoanEmployeeListResponse)
async def list_loan_employees(current_user=Depends(require_role(MANAGER_ROLES))):
    return await LoanService.list_employees(current_user)


@router.post("/employees", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
async def create_loan_employee(
    body: CreateLoanEmployeeRequest,
    current_user=Depends(require_role(MANAGER_ROLES)),
):
    return await LoanService.create_employee(body.model_dump(), current_user)


@router.patch("/employees/{employee_id}", response_model=Dict[str, Any])
async def update_loan_employee(
    employee_id: str,
    body: UpdateLoanEmployeeRequest,
    current_user=Depends(require_role(MANAGER_ROLES)),
):
    return await LoanService.update_employee(
        employee_id, body.model_dump(exclude_none=True), current_user
    )


# ---------------------------------------------------------------------------
# Clients
# ---------------------------------------------------------------------------

@router.get("/clients", response_model=LoanClientListResponse)
async def list_loan_clients(
    status_filter: Optional[str] = Query(None, alias="status"),
    employee_id: Optional[str] = Query(None),
    loan_type: Optional[str] = Query(None),
    current_user=Depends(get_current_user),
):
    return await LoanService.list_clients(
        current_user,
        status=status_filter,
        employee_id=employee_id,
        loan_type=loan_type,
    )


@router.post("/clients", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
async def create_loan_client(
    body: CreateLoanClientRequest,
    current_user=Depends(require_role(MANAGER_ROLES)),
):
    return await LoanService.create_client(body.model_dump(), current_user)


@router.post("/clients/import", response_model=ClientImportResponse)
async def import_loan_clients(
    file: UploadFile = File(..., description="CSV or XLSX client list"),
    current_user=Depends(require_role(MANAGER_ROLES)),
):
    content = await file.read()
    return await LoanService.import_clients(file.filename or "", content, current_user)


@router.post("/clients/auto-allocate", response_model=Dict[str, Any])
async def auto_allocate_loan_clients(
    body: AutoAllocateClientsRequest,
    current_user=Depends(require_role(MANAGER_ROLES)),
):
    return await LoanService.auto_allocate_clients(body.model_dump(), current_user)


@router.patch("/clients/{client_id}", response_model=Dict[str, Any])
async def update_loan_client(
    client_id: str,
    body: UpdateLoanClientRequest,
    current_user=Depends(require_role(MANAGER_ROLES)),
):
    return await LoanService.update_client(
        client_id, body.model_dump(exclude_none=True), current_user
    )


@router.post("/clients/{client_id}/assign", response_model=Dict[str, Any])
async def assign_loan_client(
    client_id: str,
    body: AssignLoanClientRequest,
    current_user=Depends(require_role(MANAGER_ROLES)),
):
    return await LoanService.assign_client(client_id, body.model_dump(), current_user)


@router.get("/clients/{client_id}/activity", response_model=Dict[str, Any])
async def loan_client_activity(
    client_id: str,
    current_user=Depends(get_current_user),
):
    return await LoanService.client_activity(client_id, current_user)


# ---------------------------------------------------------------------------
# Tasks
# ---------------------------------------------------------------------------

@router.get("/tasks", response_model=LoanTaskListResponse)
async def list_loan_tasks(
    status_filter: Optional[str] = Query(None, alias="status"),
    priority: Optional[str] = Query(None),
    employee_id: Optional[str] = Query(None),
    client_id: Optional[str] = Query(None),
    due_from: Optional[datetime] = Query(None),
    due_to: Optional[datetime] = Query(None),
    current_user=Depends(get_current_user),
):
    return await LoanService.list_tasks(
        current_user,
        status=status_filter,
        priority=priority,
        employee_id=employee_id,
        client_id=client_id,
        due_from=due_from,
        due_to=due_to,
    )


@router.post("/tasks", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
async def create_loan_task(
    body: CreateLoanTaskRequest,
    current_user=Depends(require_role(MANAGER_ROLES)),
):
    return await LoanService.create_task(body.model_dump(), current_user)


@router.patch("/tasks/{task_id}", response_model=Dict[str, Any])
async def update_loan_task(
    task_id: str,
    body: UpdateLoanTaskRequest,
    current_user=Depends(get_current_user),
):
    return await LoanService.update_task(
        task_id, body.model_dump(exclude_none=True), current_user
    )


# ---------------------------------------------------------------------------
# Call logs
# ---------------------------------------------------------------------------

@router.get("/call-logs", response_model=LoanCallLogListResponse)
async def list_loan_call_logs(
    employee_id: Optional[str] = Query(None),
    client_id: Optional[str] = Query(None),
    call_status: Optional[str] = Query(None),
    follow_up: Optional[bool] = Query(None),
    date_from: Optional[datetime] = Query(None),
    date_to: Optional[datetime] = Query(None),
    current_user=Depends(get_current_user),
):
    return await LoanService.list_call_logs(
        current_user,
        employee_id=employee_id,
        client_id=client_id,
        call_status=call_status,
        follow_up=follow_up,
        date_from=date_from,
        date_to=date_to,
    )


@router.post("/call-logs", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
async def create_loan_call_log(
    body: CreateLoanCallLogRequest,
    current_user=Depends(get_current_user),
):
    return await LoanService.create_call_log(body.model_dump(), current_user)


# ---------------------------------------------------------------------------
# Follow-ups
# ---------------------------------------------------------------------------

@router.get("/follow-ups", response_model=LoanFollowUpListResponse)
async def list_loan_follow_ups(
    employee_id: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    due_from: Optional[datetime] = Query(None),
    due_to: Optional[datetime] = Query(None),
    client_id: Optional[str] = Query(None),
    current_user=Depends(get_current_user),
):
    return await LoanService.list_follow_ups(
        current_user,
        employee_id=employee_id,
        status=status_filter,
        due_from=due_from,
        due_to=due_to,
        client_id=client_id,
    )


@router.post("/follow-ups", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
async def create_loan_follow_up(
    body: CreateLoanFollowUpRequest,
    current_user=Depends(get_current_user),
):
    return await LoanService.create_follow_up(body.model_dump(), current_user)


@router.patch("/follow-ups/{follow_up_id}", response_model=Dict[str, Any])
async def update_loan_follow_up(
    follow_up_id: str,
    body: UpdateLoanFollowUpRequest,
    current_user=Depends(get_current_user),
):
    return await LoanService.update_follow_up(
        follow_up_id, body.model_dump(exclude_none=True), current_user
    )
