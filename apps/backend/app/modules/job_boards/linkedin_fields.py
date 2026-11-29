"""Pure-mapping helpers shared by the LinkedIn XML feed and the Simple Job
Posting API provider.

All functions are side-effect free and mirror the LinkedIn Jobs XML / Job
Posting API enum values so the two ingestion surfaces stay in lockstep.
"""
from typing import Optional, Tuple

EXPERIENCE_LEVELS = [
    "ENTRY_LEVEL",
    "ASSOCIATE",
    "MID_SENIOR_LEVEL",
    "DIRECTOR",
    "EXECUTIVE",
]

EMPLOYMENT_TYPES = [
    "FULL_TIME",
    "PART_TIME",
    "CONTRACT",
    "TEMPORARY",
    "INTERNSHIP",
    "VOLUNTEER",
    "OTHER",
]

SALARY_PERIODS = [
    "YEARLY",
    "MONTHLY",
    "SEMIMONTHLY",
    "BIWEEKLY",
    "WEEKLY",
    "DAILY",
    "HOURLY",
    "ONCE",
]


def to_experience_level(raw) -> Optional[str]:
    """Map the app's free-text experience field to a LinkedIn level.

    Numeric year ranges are bucketed first (e.g. "3-5 years" → MID_SENIOR_LEVEL,
    "10+ years" → DIRECTOR); keyword fallbacks cover qualitative labels.
    Returns None when nothing sensible can be inferred so the caller can omit
    the field (it is optional on both the feed and the API).
    """
    import re

    v = str(raw or "").strip().lower()
    if not v:
        return None
    for token in ("executive", "c-suite", "csuite", "vp ", " vp", "cfo", "cio", "cto", "ceo"):
        if token in v:
            return "EXECUTIVE"

    numbers = [int(n) for n in re.findall(r"\d+", v) if int(n) <= 30]
    years = max(numbers) if numbers else None
    if years is not None:
        if "director" in v or "vp" in v or years >= 10:
            return "DIRECTOR"
        if years >= 3:
            return "MID_SENIOR_LEVEL"
        if years >= 1:
            return "ASSOCIATE"
        return "ENTRY_LEVEL"

    if "director" in v or "vp" in v:
        return "DIRECTOR"
    for token in ("senior", "sr.", " sr", "lead", "experienced", "principal"):
        if token in v:
            return "MID_SENIOR_LEVEL"
    if "mid" in v or "associate" in v:
        return "ASSOCIATE"
    for token in ("entry", "junior", "fresher", "intern", "graduate", "trainee"):
        if token in v:
            return "ENTRY_LEVEL"
    if any(y in v for y in ("year", "yr")):
        return "ASSOCIATE"
    return None


def to_employment_type(raw) -> Optional[str]:
    """Map contract_type to a LinkedIn employment type (single value)."""
    v = str(raw or "").strip().lower()
    if not v:
        return None
    if "intern" in v:
        return "INTERNSHIP"
    if "full" in v:
        return "FULL_TIME"
    if "part" in v:
        return "PART_TIME"
    if "contract" in v or "freelance" in v or "consult" in v:
        return "CONTRACT"
    if "temporary" in v or "temp" in v or "season" in v or "fixed" in v:
        return "TEMPORARY"
    if "volunteer" in v:
        return "VOLUNTEER"
    return "OTHER"


def to_salary_period(raw) -> str:
    v = str(raw or "").strip().lower()
    if "hour" in v:
        return "HOURLY"
    if "day" in v:
        return "DAILY"
    if "week" in v:
        return "WEEKLY"
    if "month" in v or "monthly" in v:
        return "MONTHLY"
    if "year" in v or "annual" in v or "annum" in v:
        return "YEARLY"
    return "YEARLY"


def to_workplace_types(is_remote) -> list:
    """workplaceTypes accepts On-site / Hybrid / Remote. App has no hybrid
    flag, so fall back to Remote when `isRemote` or On-site otherwise."""
    return ["Remote"] if is_remote else ["On-site"]


def salary_range(job) -> Optional[Tuple[int, int, str, str]]:
    """Return (low_amount, high_amount, currency_code, period) or None."""
    low = _as_int(getattr(job, "salaryMin", None))
    high = _as_int(getattr(job, "salaryMax", None))
    if low is None and high is None:
        return None
    currency = str(getattr(job, "salaryCurrency", None) or "").strip().upper() or "USD"
    period = to_salary_period(getattr(job, "salaryFrequency", None))
    return low, high, currency, period


def _as_int(value):
    try:
        if value is None:
            return None
        return int(float(value))
    except (TypeError, ValueError):
        return None