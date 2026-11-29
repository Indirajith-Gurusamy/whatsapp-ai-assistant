"""Service layer for admin operations."""
import logging
import secrets
import string
from typing import Optional, Tuple
from datetime import datetime
from fastapi import HTTPException, status
from app.db.prisma import Prisma
from app.db.prisma.enums import UserRole
from app.core.string_ids import sid
from app.modules.auth.utils import hash_password

logger = logging.getLogger(__name__)


def generate_random_password(length: int = 12) -> str:
    """Generate a random password with letters, digits, and special characters."""
    alphabet = string.ascii_letters + string.digits + "!@#$%&*"
    return ''.join(secrets.choice(alphabet) for _ in range(length))


class AdminService:
    """Service for administrative operations."""
    
    def __init__(self, db: Prisma):
        self.db = db

    async def assert_manageable_user(self, user_id: int, actor_role: str):
        """Managers may manage users, but never administrator accounts."""
        target = await self.db.user.find_unique(where={'id': user_id})
        if not target:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )
        if actor_role != 'ADMIN' and target.role == UserRole.ADMIN:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Managers cannot manage administrator accounts"
            )
        return target
    
    async def get_all_users(
        self,
        skip: int = 0,
        limit: int = 50,
        search: Optional[str] = None,
        role: Optional[str] = None,
        is_active: Optional[bool] = None,
    ) -> Tuple[list, int]:
        """
        Get paginated list of all users.

        Args:
            skip: Number of records to skip
            limit: Maximum number of records to return
            search: Optional filter on name or email (case-insensitive)
            role: Optional filter by role (USER, LOAN_AGENT, HR, MANAGER or ADMIN)
            is_active: Optional filter by active status

        Returns:
            Tuple of (users list, total count)
        """
        conditions = []
        if search and search.strip():
            q = search.strip()
            conditions.append({
                'OR': [
                    {'name': {'contains': q, 'mode': 'insensitive'}},
                    {'email': {'contains': q, 'mode': 'insensitive'}},
                ]
            })
        if role:
            role_upper = role.strip().upper()
            if role_upper in ('USER', 'LOAN_AGENT', 'HR', 'MANAGER', 'ADMIN'):
                conditions.append({'role': role_upper})
        if is_active is not None:
            conditions.append({'isActive': is_active})

        where = {'AND': conditions} if conditions else None

        total = await self.db.user.count(where=where)

        users = await self.db.user.find_many(
            where=where,
            skip=skip,
            take=limit,
            order={'createdAt': 'desc'},
        )

        logger.info(
            "Retrieved %s users (skip=%s, limit=%s, total=%s, search=%r, role=%r, is_active=%r)",
            len(users),
            skip,
            limit,
            total,
            search,
            role,
            is_active,
        )
        return users, total
    
    async def count_admins(self) -> int:
        """
        Count total number of admin users.
        
        Returns:
            Number of admin users
        """
        count = await self.db.user.count(
            where={'role': UserRole.ADMIN}
        )
        return count
    
    async def hr_dashboard(self) -> dict:
        """
        Return recruitment-focused dashboard stats for HR users.
        """
        total_jobs = await self.db.job.count()
        published_jobs = await self.db.job.count(where={"isPublished": True})
        total_candidates = await self.db.candidate.count()
        total_applications = await self.db.match.count()
        active_applications = await self.db.match.count(where={"isActive": True})

        stages = await self.db.jobpipelinestage.find_many(order={"rank": "asc"})
        stage_counts: dict = {}
        for stage in stages:
            stage_counts[stage.id] = await self.db.match.count(where={"stageId": stage.id})

        jobs = await self.db.job.find_many(
            where={"isPublished": True},
            order={"createdAt": "desc"},
            include={"organization": True},
        )
        jobs_payload = []
        for job in jobs:
            count = await self.db.match.count(where={"jobId": job.id})
            jobs_payload.append({
                "id": sid(job.id),
                "title": job.title,
                "slug": job.slug,
                "location": job.location,
                "organization_name": job.organization.name if job.organization else None,
                "contract_type": job.contractType,
                "status": str(job.status).split(".")[-1] if job.status else "DRAFT",
                "applications_count": count,
            })

        recent = await self.db.match.find_many(
            order={"createdAt": "desc"},
            take=6,
            include={"candidate": True, "job": True},
        )
        recent_payload = []
        for m in recent:
            answers = m.answers if isinstance(m.answers, dict) else {}
            ai = answers.get("__ai") if isinstance(answers, dict) else None
            screening = ai.get("screening") if isinstance(ai, dict) else None
            recent_payload.append({
                "id": sid(m.id),
                "candidate_name": m.candidate.fullName if m.candidate else "Unknown",
                "job_title": m.job.title if m.job else "Unknown",
                "stage_name": m.stageName,
                "match_score": float(m.matchScore) if m.matchScore is not None else None,
                "recommendation": (
                    screening.get("recommendation")
                    if isinstance(screening, dict)
                    else None
                ),
                "has_resume": bool(m.resumeUrl),
                "created_at": m.createdAt,
            })

        return {
            "total_jobs": total_jobs,
            "published_jobs": published_jobs,
            "total_candidates": total_candidates,
            "total_applications": total_applications,
            "active_applications": active_applications,
            "stages": [
                {"name": stage.name, "candidates_count": stage_counts.get(stage.id, 0)}
                for stage in stages
            ],
            "jobs": jobs_payload,
            "recent_applications": recent_payload,
        }
    
    async def change_user_role(
        self, 
        user_id: int, 
        new_role: str, 
        admin_id: int,
        actor_role: str = 'ADMIN',
    ) -> dict:
        """
        Change a user's role.
        
        Args:
            user_id: ID of user to modify
            new_role: New role (USER, LOAN_AGENT, HR, MANAGER or ADMIN)
            admin_id: ID of admin performing the action
            
        Returns:
            Updated user data
            
        Raises:
            HTTPException: If user not found or last admin demotion attempted
        """
        new_role = new_role.upper()
        if actor_role != 'ADMIN' and new_role == 'ADMIN':
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only administrators can assign the Administrator role"
            )

        # Find the target user (managers cannot modify administrator accounts)
        user = await self.assert_manageable_user(user_id, actor_role)
        
        # Prevent self-demotion
        if user_id == admin_id and new_role != 'ADMIN':
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot demote yourself"
            )
        
        # If demoting from ADMIN, check if this is the last admin
        if user.role == UserRole.ADMIN and new_role != 'ADMIN':
            admin_count = await self.count_admins()
            if admin_count <= 1:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot demote the last admin. Promote another user to admin first."
                )
        
        # Convert string role to enum
        role_map = {
            'ADMIN': UserRole.ADMIN,
            'MANAGER': UserRole.MANAGER,
            'HR': UserRole.HR,
            'LOAN_AGENT': UserRole.LOAN_AGENT,
            'USER': UserRole.USER,
        }
        role_enum = role_map.get(new_role, UserRole.USER)

        # Update user role
        updated_user = await self.db.user.update(
            where={'id': user_id},
            data={'role': role_enum}
        )

        # Keep the hidden loan profile in sync with User Management.
        from app.modules.loan.profile import (
            ensure_loan_agent_profile,
            set_loan_agent_profile_status,
        )
        if updated_user.role == UserRole.LOAN_AGENT:
            await ensure_loan_agent_profile(
                self.db,
                user_id,
                admin_id,
                admin_id,
                force_active=updated_user.isActive,
            )
        else:
            await set_loan_agent_profile_status(self.db, user_id, False, admin_id)

        logger.info(f"Admin {admin_id} changed user {user_id} role from {user.role} to {new_role}")
        
        return updated_user
    
    async def delete_user(self, user_id: int, admin_id: int, actor_role: str = 'ADMIN') -> dict:
        """
        Delete a user account.
        
        Args:
            user_id: ID of user to delete
            admin_id: ID of admin performing the action
            
        Returns:
            Success message with deleted user ID
            
        Raises:
            HTTPException: If user not found, self-deletion, or last admin deletion
        """
        # Find the target user (managers cannot delete administrator accounts)
        user = await self.assert_manageable_user(user_id, actor_role)
        
        # Prevent self-deletion
        if user_id == admin_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot delete your own account"
            )
        
        # If deleting an admin, check if this is the last admin
        if user.role == UserRole.ADMIN:
            admin_count = await self.count_admins()
            if admin_count <= 1:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot delete the last admin. Promote another user to admin first."
                )
        
        # Delete user (cascade will handle sessions and profile)
        await self.db.user.delete(where={'id': user_id})
        
        logger.info(f"Admin {admin_id} deleted user {user_id} ({user.email})")
        
        return {
            "message": f"User {user.email} deleted successfully",
            "deleted_user_id": user_id
        }
    
    async def get_admin_stats(self) -> dict:
        """
        Get statistics about users.
        
        Returns:
            Dictionary with user statistics
        """
        total_users = await self.db.user.count()
        total_admins = await self.db.user.count(where={'role': UserRole.ADMIN})
        total_active = await self.db.user.count(where={'isActive': True})
        total_verified = await self.db.user.count(where={'emailVerified': True})
        
        return {
            "total_users": total_users,
            "total_admins": total_admins,
            "total_active_users": total_active,
            "total_verified_users": total_verified
        }
    
    async def toggle_user_status(
        self, user_id: int, is_active: bool, admin_id: int, actor_role: str = 'ADMIN'
    ) -> dict:
        """
        Enable or disable a user account.
        
        Args:
            user_id: ID of user to modify
            is_active: New active status
            admin_id: ID of admin performing the action
            
        Returns:
            Updated user data
        """
        user = await self.assert_manageable_user(user_id, actor_role)
        
        if user_id == admin_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot change your own status"
            )
        
        updated_user = await self.db.user.update(
            where={'id': user_id},
            data={'isActive': is_active}
        )

        if updated_user.role == UserRole.LOAN_AGENT:
            from app.modules.loan.profile import set_loan_agent_profile_status
            await set_loan_agent_profile_status(self.db, user_id, is_active, admin_id)

        action = "enabled" if is_active else "disabled"
        logger.info(f"Admin {admin_id} {action} user {user_id}")
        
        return updated_user
    
    async def verify_user_manually(
        self, user_id: int, admin_id: int, actor_role: str = 'ADMIN'
    ) -> dict:
        """
        Manually verify a user's email.
        
        Args:
            user_id: ID of user to verify
            admin_id: ID of admin performing the action
            
        Returns:
            Updated user data
        """
        user = await self.assert_manageable_user(user_id, actor_role)
        
        if user.emailVerified:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="User is already verified"
            )
        
        updated_user = await self.db.user.update(
            where={'id': user_id},
            data={
                'emailVerified': True,
                'verificationOtp': None,
                'verificationOtpExp': None
            }
        )
        
        logger.info(f"Admin {admin_id} manually verified user {user_id}")
        
        return updated_user
    
    async def reset_user_password(
        self, user_id: int, admin_id: int, actor_role: str = 'ADMIN'
    ) -> str:
        """
        Reset user password and send temporary password via email.
        
        Args:
            user_id: ID of user to reset
            admin_id: ID of admin performing the action
            
        Returns:
            Success message
        """
        user = await self.assert_manageable_user(user_id, actor_role)
        
        if user_id == admin_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot reset your own password through admin panel"
            )
        
        temp_password = generate_random_password()
        hashed = hash_password(temp_password)
        
        await self.db.user.update(
            where={'id': user_id},
            data={
                'password': hashed,
                'mustChangePassword': True
            }
        )
        
        await self.db.session.delete_many(where={'userId': user_id})
        
        logger.warning(
            f"Admin {admin_id} reset password for user {user_id}. "
            f"Email unavailable — temp password returned to admin."
        )

        return temp_password

    async def bulk_delete_users(
        self, user_ids: list, admin_id: int, actor_role: str = 'ADMIN'
    ) -> dict:
        """Delete multiple users; collects per-id errors."""
        deleted = []
        errors = []
        for uid in user_ids:
            try:
                result = await self.delete_user(int(uid), admin_id, actor_role)
                deleted.append(result.get("deleted_user_id", uid))
            except HTTPException as exc:
                errors.append({"user_id": uid, "error": exc.detail})
        return {"deleted": deleted, "errors": errors}

