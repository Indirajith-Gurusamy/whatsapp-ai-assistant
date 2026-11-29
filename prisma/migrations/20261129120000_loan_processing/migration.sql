-- Loan processing: call and task tracking module.
-- All IDs are generated in the database; system-generated fields are never
-- accepted from API clients.

DO $$ BEGIN
    CREATE TYPE "LoanTaskStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'FOLLOW_UP_REQUIRED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE "LoanTaskPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE "LoanCallStatus" AS ENUM ('CONNECTED', 'NO_ANSWER', 'BUSY', 'WRONG_NUMBER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE "LoanClientResponse" AS ENUM ('INTERESTED', 'NOT_INTERESTED', 'NEED_MORE_INFORMATION', 'DOCUMENTS_REQUIRED', 'CALL_BACK', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE "LoanFollowUpStatus" AS ENUM ('PENDING', 'COMPLETED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "loan_employees" (
    "id" VARCHAR(8) NOT NULL DEFAULT substr(md5(random()::text || clock_timestamp()::text), 1, 8),
    "user_id" INTEGER NOT NULL,
    "phone" VARCHAR(50),
    "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    "daily_target" INTEGER NOT NULL DEFAULT 20,
    "date_joined" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by_id" INTEGER,
    "updated_by_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "loan_employees_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "loan_employees_user_id_key" ON "loan_employees"("user_id");
CREATE INDEX IF NOT EXISTS "loan_employees_status_idx" ON "loan_employees"("status");

CREATE TABLE IF NOT EXISTS "loan_clients" (
    "id" VARCHAR(8) NOT NULL DEFAULT substr(md5(random()::text || clock_timestamp()::text), 1, 8),
    "name" VARCHAR(255) NOT NULL,
    "contact_number" VARCHAR(50) NOT NULL,
    "email" VARCHAR(255),
    "loan_type" VARCHAR(100),
    "loan_status" VARCHAR(50),
    "assigned_employee_id" VARCHAR(8),
    "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" INTEGER,
    "updated_by_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "loan_clients_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "loan_clients_assigned_employee_id_idx" ON "loan_clients"("assigned_employee_id");
CREATE INDEX IF NOT EXISTS "loan_clients_status_idx" ON "loan_clients"("status");
CREATE INDEX IF NOT EXISTS "loan_clients_name_idx" ON "loan_clients"("name");

CREATE TABLE IF NOT EXISTS "loan_tasks" (
    "id" VARCHAR(8) NOT NULL DEFAULT substr(md5(random()::text || clock_timestamp()::text), 1, 8),
    "client_id" VARCHAR(8) NOT NULL,
    "employee_id" VARCHAR(8) NOT NULL,
    "task_type" VARCHAR(100) NOT NULL,
    "due_date" TIMESTAMPTZ,
    "priority" "LoanTaskPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "LoanTaskStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "assigned_date" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by_id" INTEGER,
    "updated_by_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "loan_tasks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "loan_tasks_client_id_idx" ON "loan_tasks"("client_id");
CREATE INDEX IF NOT EXISTS "loan_tasks_employee_id_idx" ON "loan_tasks"("employee_id");
CREATE INDEX IF NOT EXISTS "loan_tasks_status_idx" ON "loan_tasks"("status");
CREATE INDEX IF NOT EXISTS "loan_tasks_due_date_idx" ON "loan_tasks"("due_date");

CREATE TABLE IF NOT EXISTS "loan_call_logs" (
    "id" VARCHAR(8) NOT NULL DEFAULT substr(md5(random()::text || clock_timestamp()::text), 1, 8),
    "client_id" VARCHAR(8) NOT NULL,
    "employee_id" VARCHAR(8) NOT NULL,
    "task_id" VARCHAR(8),
    "call_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "call_status" "LoanCallStatus" NOT NULL,
    "client_response" "LoanClientResponse" NOT NULL,
    "follow_up_required" BOOLEAN NOT NULL DEFAULT false,
    "follow_up_date" TIMESTAMPTZ,
    "notes" TEXT,
    "created_by_id" INTEGER,
    "updated_by_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "loan_call_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "loan_call_logs_client_id_idx" ON "loan_call_logs"("client_id");
CREATE INDEX IF NOT EXISTS "loan_call_logs_employee_id_idx" ON "loan_call_logs"("employee_id");
CREATE INDEX IF NOT EXISTS "loan_call_logs_task_id_idx" ON "loan_call_logs"("task_id");
CREATE INDEX IF NOT EXISTS "loan_call_logs_call_at_idx" ON "loan_call_logs"("call_at");
CREATE INDEX IF NOT EXISTS "loan_call_logs_call_status_idx" ON "loan_call_logs"("call_status");

CREATE TABLE IF NOT EXISTS "loan_follow_ups" (
    "id" VARCHAR(8) NOT NULL DEFAULT substr(md5(random()::text || clock_timestamp()::text), 1, 8),
    "call_log_id" VARCHAR(8),
    "client_id" VARCHAR(8) NOT NULL,
    "employee_id" VARCHAR(8) NOT NULL,
    "task_id" VARCHAR(8),
    "due_date" TIMESTAMPTZ NOT NULL,
    "reason" TEXT,
    "status" "LoanFollowUpStatus" NOT NULL DEFAULT 'PENDING',
    "completed_at" TIMESTAMPTZ,
    "created_by_id" INTEGER,
    "updated_by_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "loan_follow_ups_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "loan_follow_ups_call_log_id_idx" ON "loan_follow_ups"("call_log_id");
CREATE INDEX IF NOT EXISTS "loan_follow_ups_client_id_idx" ON "loan_follow_ups"("client_id");
CREATE INDEX IF NOT EXISTS "loan_follow_ups_employee_id_idx" ON "loan_follow_ups"("employee_id");
CREATE INDEX IF NOT EXISTS "loan_follow_ups_due_date_idx" ON "loan_follow_ups"("due_date");
CREATE INDEX IF NOT EXISTS "loan_follow_ups_status_idx" ON "loan_follow_ups"("status");

DO $$ BEGIN
    ALTER TABLE "loan_clients" ADD CONSTRAINT "loan_clients_assigned_employee_id_fkey"
        FOREIGN KEY ("assigned_employee_id") REFERENCES "loan_employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "loan_tasks" ADD CONSTRAINT "loan_tasks_client_id_fkey"
        FOREIGN KEY ("client_id") REFERENCES "loan_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "loan_tasks" ADD CONSTRAINT "loan_tasks_employee_id_fkey"
        FOREIGN KEY ("employee_id") REFERENCES "loan_employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "loan_call_logs" ADD CONSTRAINT "loan_call_logs_client_id_fkey"
        FOREIGN KEY ("client_id") REFERENCES "loan_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "loan_call_logs" ADD CONSTRAINT "loan_call_logs_employee_id_fkey"
        FOREIGN KEY ("employee_id") REFERENCES "loan_employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "loan_call_logs" ADD CONSTRAINT "loan_call_logs_task_id_fkey"
        FOREIGN KEY ("task_id") REFERENCES "loan_tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "loan_follow_ups" ADD CONSTRAINT "loan_follow_ups_call_log_id_fkey"
        FOREIGN KEY ("call_log_id") REFERENCES "loan_call_logs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "loan_follow_ups" ADD CONSTRAINT "loan_follow_ups_task_id_fkey"
        FOREIGN KEY ("task_id") REFERENCES "loan_tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "loan_follow_ups" ADD CONSTRAINT "loan_follow_ups_client_id_fkey"
        FOREIGN KEY ("client_id") REFERENCES "loan_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    ALTER TABLE "loan_follow_ups" ADD CONSTRAINT "loan_follow_ups_employee_id_fkey"
        FOREIGN KEY ("employee_id") REFERENCES "loan_employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
