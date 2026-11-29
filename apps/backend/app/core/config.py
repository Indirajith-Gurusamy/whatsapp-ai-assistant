"""Configuration management using Pydantic Settings."""
from typing import Optional
from pydantic_settings import BaseSettings

from app.core.env_loader import load_env

load_env()


class Settings(BaseSettings):
    """Application settings with environment variable support."""
    
    # Server Configuration
    PORT: int = 8000
    HOST: str = "0.0.0.0"
    
    # Database Configuration (Supabase PostgreSQL URI — direct connection, port 5432)
    DATABASE_URL: str = "postgresql://postgres:password@localhost:5432/whatsapp_ai"

    # Supabase (Storage + auth for resumes bucket)
    SUPABASE_URL: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_RESUME_BUCKET: str = "resume"

    # Google Sheets (live mirror of loan call logs)
    # OAuth user credentials are preferred; service-account JSON remains as a fallback.
    GOOGLE_OAUTH_CLIENT_ID: str = ""
    GOOGLE_OAUTH_CLIENT_SECRET: str = ""
    GOOGLE_OAUTH_REFRESH_TOKEN: str = ""
    GOOGLE_OAUTH_REDIRECT_URI: str = "http://localhost:8765/oauth2callback"
    GOOGLE_OAUTH_LOGIN_HINT: str = ""
    GOOGLE_OAUTH_TOKEN_URI: str = "https://oauth2.googleapis.com/token"
    GOOGLE_OAUTH_AUTH_URI: str = "https://accounts.google.com/o/oauth2/v2/auth"
    # Value can be the full service-account JSON or an absolute path to the JSON file.
    GOOGLE_SERVICE_ACCOUNT_JSON: str = ""
    GOOGLE_SHEET_ID: str = ""
    GOOGLE_SHEET_GID: str = ""
    GOOGLE_SHEET_LOAN_DETAILS_NAME: str = "Loan Details"
    GOOGLE_SHEET_CALL_LOGS_RANGE: str = "Call Logs!A:I"
    GOOGLE_SHEET_TIMEOUT_SECONDS: float = 10.0
    
    # Twilio WhatsApp Configuration
    VERIFY_TOKEN: str = "VERIFY_TOKEN"
    TWILIO_ACCOUNT_SID: str = ""
    TWILIO_AUTH_TOKEN: str = ""
    TWILIO_WHATSAPP_NUMBER: str = ""  # Format: whatsapp:+14155238886
    RESPONSE_PHONE_NUMBER: Optional[str] = None  # If None, replies go to original sender
    
    # Groq API Configuration
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "openai/gpt-oss-120b"
    
    # Gemini API (Optional)
    GEMINI_API_KEY: Optional[str] = None
    
    # SMTP Configuration
    SMTP_SERVER: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SENDER_EMAIL: str = ""
    SENDER_PASSWORD: str = ""
    RECIPIENT_EMAIL: str = ""
    
    # JWT Configuration
    JWT_SECRET_KEY: str = "your-secret-key-change-in-production-min-32-chars"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    
    # Frontend URL for email links
    FRONTEND_URL: str = "http://localhost:3000"
    
    # Email verification
    VERIFICATION_OTP_EXPIRE_MINUTES: int = 5
    
    # Admin Configuration
    ADMIN_SIGNUP_CODE: str = "CHANGE_THIS_ADMIN_CODE_IN_PRODUCTION"
    
    # Security
    ENCRYPTION_KEY: Optional[str] = None

    # Logging Configuration
    LOG_LEVEL: str = "INFO"

    # Gmail IMAP Configuration (seed defaults for EMAIL settings)
    GMAIL_EMAIL: str = ""
    GMAIL_APP_PASSWORD: str = ""
    GMAIL_IMAP_HOST: str = "imap.gmail.com"
    GMAIL_IMAP_PORT: int = 993
    GMAIL_POLL_INTERVAL_SECONDS: int = 60
    
    class Config:
        case_sensitive = True


# Global settings instance
settings = Settings()
