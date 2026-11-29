#!/usr/bin/env python3
"""Seed deterministic data for manually testing the loan module.

Usage (from repo root, with APP_ENV=test):
    $env:APP_ENV='test'; $env:DATABASE_URL='postgresql://postgres:postgres@localhost:5432/whatsapp_loan_test'
    venv\\Scripts\\python.exe scripts/seed_loan_test.py
"""
import asyncio
import os
import sys
from datetime import datetime, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "apps", "backend"))

from app.core.datetime_utils import utc_now  # noqa: E402
from app.db.client import get_db, disconnect_db  # noqa: E402
from app.db.prisma.enums import (  # noqa: E402
    LoanCallStatus,
    LoanClientResponse,
    LoanFollowUpStatus,
    LoanTaskPriority,
    LoanTaskStatus,
    UserRole,
)
from app.modules.auth.utils import hash_password  # noqa: E402


USERS = [
    ("admin@loanapp.com", "Admin User", "Admin@123!", UserRole.ADMIN),
    ("manager@loanapp.com", "HR User", "Manager@123!", UserRole.HR),
    ("mgr@loanapp.com", "Loan Manager", "Mgr@123!", UserRole.MANAGER),
    ("emp1@loanapp.com", "Alice Employee", "Employee@123!", UserRole.LOAN_AGENT),
    ("emp2@loanapp.com", "Bob Employee", "Employee@123!", UserRole.LOAN_AGENT),
]

CLIENTS = [
    ("Rahul Sharma", "9000000001", "rahul@example.com", "Personal", "New", 0),
    ("Priya Patel", "9000000002", "priya@example.com", "Home", "In Review", 0),
    ("Aman Verma", "9000000003", "aman@example.com", "Business", "New", 0),
    ("Neha Gupta", "9000000004", "neha@example.com", "Personal", "Approved", 1),
    ("Vikram Singh", "9000000005", "vikram@example.com", "Home", "New", 1),
    ("Sneha Iyer", "9000000006", "sneha@example.com", "Business", "Documents Pending", 1),
]

TASK_TYPES = [
    "Initial Contact",
    "Document Collection",
    "Verification Call",
    "Initial Contact",
    "Eligibility Check",
    "Final Confirmation",
]


async def main() -> None:
    db = await get_db()
    now = utc_now()

    # Clean previous seed data (dedicated test database only).
    await db.loanfollowup.delete_many()
    await db.loancalllog.delete_many()
    await db.loantask.delete_many()
    await db.loanclient.delete_many()
    await db.loanemployee.delete_many()

    # Remove users created by earlier E2E runs so the suite is repeatable.
    await db.user.delete_many(
        where={
            "email": {
                "in": [
                    "e2e-hire@loanapp.com",
                    "e2e-mgr@loanapp.com",
                    "e2e-manager@loanapp.com",
                    "ui-hire@loanapp.com",
                    "auto-agent@loanapp.com",
                    "standard-user@loanapp.com",
                    "invalid-limit@loanapp.com",
                ]
            }
        }
    )

    users = {}
    for email, name, password, role in USERS:
        existing = await db.user.find_unique(where={"email": email})
        if existing:
            await db.user.update(
                where={"id": existing.id},
                data={
                    "name": name,
                    "password": hash_password(password),
                    "role": role,
                    "isActive": True,
                    "mustChangePassword": False,
                },
            )
            user = existing
        else:
            user = await db.user.create(
                data={
                    "email": email,
                    "name": name,
                    "password": hash_password(password),
                    "role": role,
                    "isActive": True,
                    "emailVerified": True,
                    "mustChangePassword": False,
                }
            )
        users[email] = user

    employees = []
    for email, target in (("emp1@loanapp.com", 24), ("emp2@loanapp.com", 28)):
        profile = await db.loanemployee.create(
            data={
                "userId": users[email].id,
                "phone": "9999999991" if target == 24 else "9999999992",
                "status": "ACTIVE",
                "dailyTarget": target,
                "dateJoined": now - timedelta(days=45),
            }
        )
        employees.append(profile)

    clients = []
    for name, contact, email, loan_type, loan_status, emp_index in CLIENTS:
        client = await db.loanclient.create(
            data={
                "name": name,
                "contactNumber": contact,
                "email": email,
                "loanType": loan_type,
                "loanStatus": loan_status,
                "assignedEmployeeId": employees[emp_index].id,
                "status": "ACTIVE",
                "createdAt": now - timedelta(days=10),
            }
        )
        clients.append(client)

    statuses = [
        LoanTaskStatus.PENDING,
        LoanTaskStatus.IN_PROGRESS,
        LoanTaskStatus.FOLLOW_UP_REQUIRED,
        LoanTaskStatus.COMPLETED,
        LoanTaskStatus.PENDING,
        LoanTaskStatus.IN_PROGRESS,
    ]
    tasks = []
    for index, (client, task_type, status) in enumerate(zip(clients, TASK_TYPES, statuses)):
        employee = employees[0] if index < 3 else employees[1]
        task = await db.loantask.create(
            data={
                "clientId": client.id,
                "employeeId": employee.id,
                "taskType": task_type,
                "dueDate": now + timedelta(days=(index % 4) - 1),
                "priority": [LoanTaskPriority.MEDIUM, LoanTaskPriority.HIGH, LoanTaskPriority.LOW][index % 3],
                "status": status,
                "notes": "Seeded test task",
                "assignedDate": now - timedelta(days=5),
            }
        )
        tasks.append(task)

    calls = []
    for index, (client, task) in enumerate(zip(clients, tasks)):
        call_status = LoanCallStatus.NO_ANSWER if index in (2, 5) else LoanCallStatus.CONNECTED
        response = (
            LoanClientResponse.NEED_MORE_INFORMATION if index in (2, 5)
            else LoanClientResponse.DOCUMENTS_REQUIRED if index in (1, 4)
            else LoanClientResponse.INTERESTED
        )
        follow_up = index in (0, 3)
        call = await db.loancalllog.create(
            data={
                "clientId": client.id,
                "employeeId": task.employeeId,
                "taskId": task.id,
                "callAt": now - timedelta(hours=index),
                "callStatus": call_status,
                "clientResponse": response,
                "followUpRequired": follow_up,
                "followUpDate": now + timedelta(days=1) if follow_up else None,
                "notes": "Seeded call log",
            }
        )
        calls.append(call)

    # One follow-up due today (for the Due Today highlight) and one completed.
    await db.loanfollowup.create(
        data={
            "callLogId": calls[0].id,
            "clientId": clients[0].id,
            "employeeId": tasks[0].employeeId,
            "taskId": tasks[0].id,
            "dueDate": now.replace(hour=12, minute=0, second=0, microsecond=0),
            "reason": "Call back about documents",
            "status": LoanFollowUpStatus.PENDING,
        }
    )
    await db.loanfollowup.create(
        data={
            "callLogId": calls[3].id,
            "clientId": clients[3].id,
            "employeeId": tasks[3].employeeId,
            "taskId": tasks[3].id,
            "dueDate": now + timedelta(days=1),
            "reason": "Send loan agreement",
            "status": LoanFollowUpStatus.PENDING,
        }
    )
    await db.loanfollowup.create(
        data={
            "callLogId": calls[4].id,
            "clientId": clients[4].id,
            "employeeId": tasks[4].employeeId,
            "taskId": tasks[4].id,
            "dueDate": now - timedelta(days=1),
            "reason": "Already verified",
            "status": LoanFollowUpStatus.COMPLETED,
            "completedAt": now - timedelta(hours=2),
        }
    )

    print("Seed complete:")
    print("  users:", ", ".join(f"{e}={p}" for e, _, p, _ in USERS))
    print("  employees:", len(employees), "clients:", len(clients), "tasks:", len(tasks), "calls:", len(calls))
    await disconnect_db()


if __name__ == "__main__":
    asyncio.run(main())
