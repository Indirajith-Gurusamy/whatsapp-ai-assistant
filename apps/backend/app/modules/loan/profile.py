"""Internal helpers for the hidden LoanEmployee profile.

Loan agents are ordinary users from User Management. The LoanEmployee row is an
implementation detail used only for call limits, assignment and reports, so it
is created and synchronised automatically when a user is given the LOAN_AGENT
role.
"""
from typing import Any, Optional

from app.modules.settings.service import SettingsService


def _positive_int(value: Any, fallback: int) -> int:
    try:
        return int(str(value).strip())
    except (TypeError, ValueError):
        return fallback


async def default_daily_target(db) -> int:
    """Return the configured default target, clamped to the configured limits."""
    values = await SettingsService(db).get_settings("LOAN")
    minimum = max(1, _positive_int(values.get("min_daily_calls"), 24))
    maximum = max(minimum, _positive_int(values.get("max_daily_calls"), 36))
    default = _positive_int(values.get("default_daily_calls"), 24)
    return min(max(default, minimum), maximum)


async def ensure_loan_agent_profile(
    db,
    user_id: int,
    created_by_id: Optional[int] = None,
    updated_by_id: Optional[int] = None,
    force_active: Optional[bool] = None,
):
    """Create the hidden profile once, or sync its status when requested."""
    profile = await db.loanemployee.find_unique(
        where={"userId": user_id},
        include={"user": True},
    )
    if profile:
        if force_active is None:
            return profile
        next_status = "ACTIVE" if force_active else "INACTIVE"
        if profile.status == next_status:
            return profile
        return await db.loanemployee.update(
            where={"id": profile.id},
            data={"status": next_status, "updatedById": updated_by_id or created_by_id or user_id},
            include={"user": True},
        )

    actor_id = created_by_id or updated_by_id or user_id
    target = await default_daily_target(db)
    return await db.loanemployee.create(
        data={
            "userId": user_id,
            "status": "ACTIVE" if force_active is not False else "INACTIVE",
            "dailyTarget": target,
            "createdById": actor_id,
            "updatedById": actor_id,
        },
        include={"user": True},
    )


async def set_loan_agent_profile_status(db, user_id: int, is_active: bool, actor_id: int):
    """Keep the hidden profile's status aligned with User Management."""
    profile = await db.loanemployee.find_unique(where={"userId": user_id})
    if not profile:
        return None
    status = "ACTIVE" if is_active else "INACTIVE"
    if profile.status == status:
        return profile
    return await db.loanemployee.update(
        where={"id": profile.id},
        data={"status": status, "updatedById": actor_id},
    )
