-- Managers have full workspace access except app-level configuration.
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'MANAGER';
