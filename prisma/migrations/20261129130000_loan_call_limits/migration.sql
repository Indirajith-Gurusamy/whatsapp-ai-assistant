-- Add loan settings category and align the default daily call target.
ALTER TYPE "SettingCategory" ADD VALUE 'LOAN';
ALTER TABLE "loan_employees" ALTER COLUMN "daily_target" SET DEFAULT 24;
