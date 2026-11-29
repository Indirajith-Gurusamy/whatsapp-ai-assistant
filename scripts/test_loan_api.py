#!/usr/bin/env python3
"""End-to-end API checks for the loan module against a running local backend."""
import csv
import io
import sys
import time

import requests

BASE = "http://localhost:8000/api/v1"
PASSWORD = {
    "admin@loanapp.com": "Admin@123!",
    "manager@loanapp.com": "Manager@123!",
    "mgr@loanapp.com": "Mgr@123!",
    "emp1@loanapp.com": "Employee@123!",
    "emp2@loanapp.com": "Employee@123!",
    "auto-agent@loanapp.com": "Agent@12345",
    "standard-user@loanapp.com": "Standard@12345",
    "e2e-manager@loanapp.com": "Manager@12345",
}

results = []


def check(label, condition, detail=""):
    results.append((label, bool(condition), detail))
    status = "PASS" if condition else "FAIL"
    print(f"[{status}] {label}" + (f" — {detail}" if detail else ""))


def login(email):
    response = requests.post(
        f"{BASE}/auth/login", json={"email": email, "password": PASSWORD[email]}, timeout=15
    )
    check(f"login {email}", response.status_code == 200, f"HTTP {response.status_code}")
    response.raise_for_status()
    return response.json()["tokens"]["access_token"]


def client(token):
    session = requests.Session()
    session.headers.update({"Authorization": f"Bearer {token}"})
    return session


def get(session, path, expected=200):
    response = session.get(f"{BASE}{path}", timeout=20)
    check(f"GET {path}", response.status_code == expected, f"HTTP {response.status_code}")
    if response.status_code == expected:
        return response.json()
    return {}


def post(session, path, payload, expected=201):
    response = session.post(f"{BASE}{path}", json=payload, timeout=20)
    check(f"POST {path}", response.status_code == expected, f"HTTP {response.status_code}: {response.text[:160] if response.status_code != expected else ''}")
    if response.status_code == expected:
        return response.json()
    return {}


def post_file(session, path, filename, content, content_type="text/csv", expected=200):
    response = session.post(
        f"{BASE}{path}",
        files={"file": (filename, content, content_type)},
        timeout=20,
    )
    check(f"POST {path}", response.status_code == expected, f"HTTP {response.status_code}: {response.text[:160] if response.status_code != expected else ''}")
    if response.status_code == expected:
        return response.json()
    return {}


def patch(session, path, payload, expected=200):
    response = session.patch(f"{BASE}{path}", json=payload, timeout=20)
    check(f"PATCH {path}", response.status_code == expected, f"HTTP {response.status_code}: {response.text[:160] if response.status_code != expected else ''}")
    if response.status_code == expected:
        return response.json()
    return {}


def create_verified_user(session, email, name, password, role):
    """Create a user through User Management APIs and verify them for login."""
    post(session, "/auth/signup", {
        "name": name,
        "email": email,
        "password": password,
        "role": role,
    })
    response = session.get(
        f"{BASE}/admin/users", params={"search": email}, timeout=20
    )
    check(f"find created user {email}", response.status_code == 200, f"HTTP {response.status_code}")
    users = response.json().get("users", []) if response.status_code == 200 else []
    user_id = next((u["id"] for u in users if u["email"] == email), None)
    check(f"created user has expected role {role}", user_id is not None and users[0]["role"] == role)
    verify = session.put(f"{BASE}/admin/users/{user_id}/verify", timeout=20) if user_id else None
    check(f"verify created user {email}", verify is not None and verify.status_code == 200,
          f"HTTP {verify.status_code if verify is not None else 'n/a'}")
    return user_id


def main():
    admin = client(login("admin@loanapp.com"))
    hr_user = client(login("manager@loanapp.com"))
    manager_user = client(login("mgr@loanapp.com"))
    emp1 = client(login("emp1@loanapp.com"))
    emp2 = client(login("emp2@loanapp.com"))

    # --- Loan Agent role from User Management -----------------------------
    auto_agent_id = create_verified_user(
        admin, "auto-agent@loanapp.com", "Auto Loan Agent", "Agent@12345", "LOAN_AGENT"
    )
    auto_agent = client(login("auto-agent@loanapp.com"))
    auto_context = get(auto_agent, "/loan/me")
    check("new Loan Agent role is active", auto_context.get("user", {}).get("role") == "LOAN_AGENT")
    check(
        "Loan Agent profile is created automatically",
        bool(auto_context.get("employee")) and auto_context["employee"].get("daily_target") == 24,
    )
    cleanup = admin.delete(f"{BASE}/admin/users/{auto_agent_id}", timeout=20)
    check("clean up auto-created Loan Agent", cleanup.status_code == 200, f"HTTP {cleanup.status_code}")

    new_manager_id = create_verified_user(
        admin, "e2e-manager@loanapp.com", "E2E Manager", "Manager@12345", "MANAGER"
    )
    new_manager = client(login("e2e-manager@loanapp.com"))
    new_manager_context = get(new_manager, "/loan/me")
    check(
        "new MANAGER role has loan manager access",
        new_manager_context.get("is_manager") is True
        and new_manager_context.get("user", {}).get("role") == "MANAGER",
    )
    cleanup = admin.delete(f"{BASE}/admin/users/{new_manager_id}", timeout=20)
    check("clean up auto-created Manager", cleanup.status_code == 200, f"HTTP {cleanup.status_code}")

    standard_user_id = create_verified_user(
        admin, "standard-user@loanapp.com", "Standard User", "Standard@12345", "USER"
    )
    standard_user = client(login("standard-user@loanapp.com"))
    get(standard_user, "/loan/me", expected=403)
    check("standard user has no loan access", True)

    get(hr_user, "/loan/me", expected=403)
    get(hr_user, "/loan/reports", expected=403)
    get(hr_user, "/settings/loan", expected=403)
    check("HR has no loan or app settings access", True)

    # MANAGER is the loan manager for allocation, reports and employee management.
    # User Management is shared with managers; app-level settings remain admin-only.
    manager = manager_user
    manager_context = get(manager, "/loan/me")
    check("manager role is active", manager_context.get("is_manager") is True)
    get(manager, "/admin/users")
    get(manager, "/admin/hr-dashboard")
    get(manager, "/settings/loan", expected=403)
    check("manager cannot access app settings", True)
    escalate = manager.put(
        f"{BASE}/admin/users/{standard_user_id}/role", json={"role": "ADMIN"}, timeout=20
    )
    check("manager cannot assign Administrator role", escalate.status_code == 403, f"HTTP {escalate.status_code}")

    # --- Admin / Manager access -------------------------------------------
    me = get(admin, "/loan/me")
    check("admin is manager", me.get("is_manager") is True)

    dashboard = get(admin, "/loan/dashboard")
    metrics = dashboard.get("metrics", {})
    check("manager dashboard client metrics", metrics.get("total_clients") == 6, str(metrics.get("total_clients")))
    check("manager dashboard performance rows", len(dashboard.get("employees", [])) == 2)
    check("manager dashboard calls today", metrics.get("calls_today") == 6, str(metrics.get("calls_today")))

    reports = get(manager, "/loan/reports")
    check("reports call status breakdown", bool(reports.get("metrics", {}).get("call_status_counts")))
    check("reports response breakdown", bool(reports.get("metrics", {}).get("client_response_counts")))

    employees = get(admin, "/loan/employees").get("employees", [])
    check("employee list has two profiles", len(employees) == 2)
    check("employee IDs are 8 chars", all(len(e["employee_id"]) == 8 for e in employees))

    clients = get(manager, "/loan/clients").get("clients", [])
    check("manager sees all clients", len(clients) == 6, str(len(clients)))
    check("client IDs are 8 chars", all(len(c["client_id"]) == 8 for c in clients))

    tasks = get(manager, "/loan/tasks").get("tasks", [])
    check("manager sees all tasks", len(tasks) == 6, str(len(tasks)))
    check("task IDs are 8 chars", all(len(t["task_id"]) == 8 for t in tasks))

    calls = get(manager, "/loan/call-logs").get("call_logs", [])
    check("manager sees all call logs", len(calls) == 6, str(len(calls)))
    check("call log IDs are 8 chars", all(len(c["call_log_id"]) == 8 for c in calls))

    follow_ups = get(manager, "/loan/follow-ups").get("follow_ups", [])
    check("manager sees seeded follow-ups", len(follow_ups) == 3, str(len(follow_ups)))

    # --- Employee isolation ------------------------------------------------
    me1 = get(emp1, "/loan/me")
    me2 = get(emp2, "/loan/me")
    emp1_id = me1["employee"]["employee_id"]
    emp2_id = me2["employee"]["employee_id"]
    check("employee context is not manager", me1.get("is_manager") is False)
    check("seeded employee uses Loan Agent role", me1.get("user", {}).get("role") == "LOAN_AGENT")
    check("employees are distinct", emp1_id != emp2_id)

    own_clients = get(emp1, "/loan/clients").get("clients", [])
    other_clients = get(emp2, "/loan/clients").get("clients", [])
    check("employee sees only allocated clients", len(own_clients) == 3, str(len(own_clients)))
    check("allocation does not overlap", not ({c["id"] for c in own_clients} & {c["id"] for c in other_clients}))

    own_tasks = get(emp1, "/loan/tasks").get("tasks", [])
    check("employee sees only own tasks", len(own_tasks) == 3 and all(t["employee_id"] == emp1_id for t in own_tasks))
    own_calls = get(emp1, "/loan/call-logs").get("call_logs", [])
    check("employee sees only own calls", len(own_calls) == 3 and all(c["employee_id"] == emp1_id for c in own_calls))

    get(emp1, "/loan/employees", expected=403)
    get(emp1, "/loan/reports", expected=403)
    get(emp1, f"/loan/clients/{other_clients[0]['id']}/activity", expected=404)

    # --- Call logging ------------------------------------------------------
    task = own_tasks[0]
    call = post(emp1, "/loan/call-logs", {
        "client_id": task["client_id"],
        "task_id": task["id"],
        "call_status": "CONNECTED",
        "client_response": "INTERESTED",
        "follow_up_required": False,
        "notes": "E2E test call",
    })
    check("call log has generated ID/timestamp", len(call.get("call_log_id", "")) == 8 and bool(call.get("call_at")))
    check("call log has employee/client snapshot", call.get("employee_id") == emp1_id and call.get("client_id") == task["client_id"])

    time.sleep(0.2)
    post(emp1, "/loan/call-logs", {
        "client_id": task["client_id"],
        "call_status": "CONNECTED",
        "client_response": "INTERESTED",
        "follow_up_required": False,
    }, expected=409)

    call_with_follow_up = post(emp1, "/loan/call-logs", {
        "client_id": own_tasks[1]["client_id"],
        "task_id": own_tasks[1]["id"],
        "call_status": "BUSY",
        "client_response": "CALL_BACK",
        "follow_up_required": True,
        "follow_up_date": "2099-01-01T09:00:00Z",
        "notes": "Call back next year",
    })
    check("follow-up required call accepted", bool(call_with_follow_up.get("id")))

    updated_tasks = get(emp1, "/loan/tasks").get("tasks", [])
    check("follow-up call sets task to FOLLOW_UP_REQUIRED",
          any(t["id"] == own_tasks[1]["id"] and t["status"] == "FOLLOW_UP_REQUIRED" for t in updated_tasks))

    # --- Task updates / notes ----------------------------------------------
    changed = patch(emp1, f"/loan/tasks/{task['id']}", {"status": "IN_PROGRESS", "notes": "E2E note"})
    check("employee can update status/notes", changed.get("status") == "IN_PROGRESS" and "E2E note" in changed.get("notes", ""))
    patch(emp1, f"/loan/tasks/{task['id']}", {"priority": "URGENT"}, expected=403)

    # --- Follow-ups ---------------------------------------------------------
    new_follow_up = post(emp1, "/loan/follow-ups", {
        "client_id": own_tasks[2]["client_id"],
        "task_id": own_tasks[2]["id"],
        "due_date": "2099-02-01T09:00:00Z",
        "reason": "E2E scheduled follow-up",
    })
    check("follow-up has generated ID", len(new_follow_up.get("follow_up_id", "")) == 8)
    completed = patch(emp1, f"/loan/follow-ups/{new_follow_up['id']}", {"status": "COMPLETED"})
    check("follow-up completion timestamp set", bool(completed.get("completed_at")))

    tasks_after = get(emp1, "/loan/tasks").get("tasks", [])
    check("completing follow-up completes linked task",
          any(t["id"] == own_tasks[2]["id"] and t["status"] == "COMPLETED" for t in tasks_after))

    # --- Manager CRUD / allocation -----------------------------------------
    created_client = post(manager, "/loan/clients", {
        "name": "E2E Test Client",
        "contact_number": "9111111111",
        "email": "e2e@example.com",
        "loan_type": "Personal",
        "loan_status": "New",
    })
    check("manager creates client with generated ID", len(created_client.get("client_id", "")) == 8)
    assigned = post(manager, f"/loan/clients/{created_client['id']}/assign", {"employee_id": emp1_id}, expected=200)
    check("manager allocates client", assigned.get("assigned_employee_id") == emp1_id)
    check("allocated client visible to employee",
          any(c["id"] == created_client["id"] for c in get(emp1, "/loan/clients").get("clients", [])))

    created_task = post(manager, "/loan/tasks", {
        "client_id": created_client["id"],
        "employee_id": emp1_id,
        "task_type": "E2E Verification",
        "priority": "HIGH",
        "due_date": "2099-03-01T09:00:00Z",
    })
    check("manager creates task with generated ID/date",
          len(created_task.get("task_id", "")) == 8 and bool(created_task.get("assigned_date")))

    created_employee = post(manager, "/loan/employees", {
        "name": "E2E Hire",
        "email": "e2e-hire@loanapp.com",
        "phone": "9222222222",
        "password": "Hire@12345",
        "role": "LOAN_AGENT",
        "daily_target": 24,
    })
    check("manager creates employee with generated ID/target",
          len(created_employee.get("employee_id", "")) == 8 and created_employee.get("daily_target") == 24)
    post(manager, "/loan/employees", {
        "name": "E2E Manager Hire", "email": "e2e-mgr@loanapp.com", "password": "Mgr@12345", "role": "HR"
    }, expected=403)

    updated_employee = patch(manager, f"/loan/employees/{created_employee['id']}", {
        "daily_target": 30, "status": "INACTIVE"
    })
    check("manager updates target/status",
          updated_employee.get("daily_target") == 30 and updated_employee.get("status") == "INACTIVE")

    activity = get(manager, f"/loan/clients/{created_client['id']}/activity")
    check("client activity aggregates data", set(["client", "tasks", "call_logs", "follow_ups"]).issubset(activity.keys()))

    # --- Filters ------------------------------------------------------------
    filtered = get(manager, f"/loan/call-logs?call_status=NO_ANSWER").get("call_logs", [])
    check("call status filter works", bool(filtered) and all(c["call_status"] == "NO_ANSWER" for c in filtered))
    filtered = get(manager, f"/loan/call-logs?follow_up=true").get("call_logs", [])
    check("follow-up filter works", bool(filtered) and all(c["follow_up_required"] for c in filtered))
    filtered = get(manager, f"/loan/tasks?status=PENDING").get("tasks", [])
    check("task status filter works", bool(filtered) and all(t["status"] == "PENDING" for t in filtered))
    filtered = get(manager, f"/loan/clients?employee_id={emp1_id}").get("clients", [])
    check("client allocation filter works", bool(filtered) and all(c["assigned_employee_id"] == emp1_id for c in filtered))

    # --- Exports ------------------------------------------------------------
    for export_type in ("clients", "tasks", "call-logs", "follow-ups"):
        response = manager.get(f"{BASE}/loan/export?export_type={export_type}", timeout=20)
        ok = response.status_code == 200 and response.text.lstrip("\ufeff").startswith(",") is False
        rows = list(csv.reader(io.StringIO(response.text.lstrip("\ufeff"))))
        check(f"export {export_type}", ok and len(rows) >= 1, f"HTTP {response.status_code}, {len(rows)} rows")

    own_export = emp1.get(f"{BASE}/loan/export?export_type=call-logs", timeout=20)
    own_rows = list(csv.reader(io.StringIO(own_export.text.lstrip("\ufeff"))))
    check("employee export is scoped to own records", len(own_rows) - 1 < len(calls))

    # --- Settings, import and auto-allocation ------------------------------
    loan_settings = get(admin, "/settings/loan").get("settings", {})
    check(
        "loan call limits configured",
        loan_settings.get("min_daily_calls") == "24"
        and loan_settings.get("max_daily_calls") == "36"
        and loan_settings.get("default_daily_calls") == "24",
        str(loan_settings),
    )

    csv_content = (
        "Client Name,Contact Number,Email,Loan Type,Loan Status,Status\n"
        "Imported One,9222222221,import1@example.com,Personal,New,ACTIVE\n"
        "Imported Two,9222222222,import2@example.com,Home,Lead,ACTIVE\n"
    )
    imported = post_file(manager, "/loan/clients/import", "clients.csv", csv_content)
    check("CSV import creates clients", imported.get("created") == 2, str(imported))
    duplicate_import = post_file(manager, "/loan/clients/import", "clients.csv", csv_content)
    check(
        "CSV import skips duplicate contacts",
        duplicate_import.get("created") == 0 and duplicate_import.get("skipped") == 2,
        str(duplicate_import),
    )

    allocation = post(
        manager,
        "/loan/clients/auto-allocate",
        {
            "employee_ids": [emp1_id],
            "target_per_employee": 24,
            "due_date": "2099-04-01T00:00:00Z",
            "task_type": "Imported Call",
            "priority": "HIGH",
        },
        expected=200,
    )
    check(
        "auto-allocation assigns clients and creates tasks",
        allocation.get("allocated") == 2
        and any(
            row.get("employee_id") == emp1_id and row.get("allocated") == 2
            for row in allocation.get("employees", [])
        ),
        str(allocation),
    )

    post(
        manager,
        "/loan/employees",
        {
            "name": "Invalid Target",
            "email": "invalid-limit@loanapp.com",
            "password": "Limit@12345",
            "role": "LOAN_AGENT",
            "daily_target": 12,
        },
        expected=400,
    )

    failed = [name for name, ok, _ in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
    if failed:
        print("FAILED:", ", ".join(failed))
        sys.exit(1)


if __name__ == "__main__":
    main()
