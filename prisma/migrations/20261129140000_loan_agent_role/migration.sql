-- Loan agents are managed from the existing User Management screen.
-- The hidden LoanEmployee profile is created by the application when a user is
-- assigned the LOAN_AGENT role.
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'LOAN_AGENT';
