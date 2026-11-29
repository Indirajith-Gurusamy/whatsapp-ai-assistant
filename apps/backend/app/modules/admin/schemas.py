"""Pydantic schemas for admin API requests and responses."""
from pydantic import BaseModel, Field, field_validator
from typing import Optional, List
from datetime import datetime


class UserListItem(BaseModel):
    """Individual user in the list response."""
    id: int
    email: str
    name: str
    role: str
    isActive: bool = Field(validation_alias="is_active")
    emailVerified: bool = Field(validation_alias="email_verified")
    mustChangePassword: bool = Field(False, validation_alias="must_change_password")
    lastLogin: Optional[datetime] = Field(None, validation_alias="last_login")
    createdAt: datetime = Field(validation_alias="created_at")
    
    class Config:
        populate_by_name = True
        from_attributes = True


class UserListResponse(BaseModel):
    """Response for listing all users."""
    users: List[UserListItem]
    total: int
    skip: int
    limit: int


class RoleChangeRequest(BaseModel):
    """Request to change a user's role."""
    role: str
    
    @field_validator('role')
    @classmethod
    def validate_role(cls, v: str) -> str:
        """Validate the role against the roles available in User Management."""
        allowed = ('USER', 'LOAN_AGENT', 'HR', 'MANAGER', 'ADMIN')
        if v not in allowed:
            raise ValueError(f'Role must be one of: {", ".join(allowed)}')
        return v


class RoleChangeResponse(BaseModel):
    """Response after changing a user's role."""
    message: str
    user: UserListItem


class UserDeleteResponse(BaseModel):
    """Response after deleting a user."""
    message: str
    deleted_user_id: int


class AdminSignupRequest(BaseModel):
    """Request for admin signup."""
    name: str = Field(..., min_length=2, max_length=255)
    email: str = Field(..., max_length=255)
    password: str = Field(..., min_length=8)
    admin_code: str = Field(..., description="Secret admin registration code")
    
    @field_validator('email')
    @classmethod
    def validate_email(cls, v: str) -> str:
        """Basic email validation."""
        if '@' not in v or '.' not in v:
            raise ValueError('Invalid email format')
        return v.lower()


class AdminStatsResponse(BaseModel):
    """Response with admin statistics."""
    total_users: int
    total_admins: int
    total_active_users: int
    total_verified_users: int


class ToggleStatusRequest(BaseModel):
    """Request to enable/disable a user."""
    is_active: bool


class ToggleStatusResponse(BaseModel):
    """Response after toggling user status."""
    message: str
    user: UserListItem


class VerifyUserResponse(BaseModel):
    """Response after manually verifying a user."""
    message: str
    user: UserListItem


class ResetPasswordResponse(BaseModel):
    """Response after admin resets user password."""
    message: str = "Password reset successfully."
    temporary_password: str
