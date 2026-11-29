"""LinkedIn Simple Job Posting provider + Indeed (paid) stub.

Automatic LinkedIn posting flows through LinkedIn's Simple Job Posting API
(POST https://api.linkedin.com/v2/simpleJobPosting, LinkedIn-Version 202604),
the same mechanism Manatal uses to auto-publish free jobs. The endpoint is
only reachable after LinkedIn approves the app (Talent Solutions / Apply
Connect partner), so until then the connector fails fast with a clear message
instead of pretending to work.

A free, approval-free automatic path already exists: the LinkedIn Jobs XML
feed at /api/careers/linkedin.xml, which an admin wires up once in LinkedIn
Recruiter ("Job source → LinkedIn Jobs XML"). Both surfaces use the same
field mappings and source attribution (`?src=<source_label>`).
"""
import json
import logging
from datetime import datetime, timezone
from urllib.parse import quote, urlencode

import httpx

from app.core.config import settings
from app.modules.job_boards.linkedin_fields import (
    to_employment_type,
    to_experience_level,
    to_salary_period,
    to_workplace_types,
)
from app.modules.job_boards.providers.base import (
    JobBoardProvider,
    JobBoardProviderError,
)

logger = logging.getLogger(__name__)

LINKEDIN_API_BASE = "https://api.linkedin.com"
LINKEDIN_VERSION = "202604"
LINKEDIN_SCOPE = "r_liteprofile r_emailaddress openid profile email w_member_social"

LINKEDIN_EMPLOYMENT = [
    "FULL_TIME",
    "PART_TIME",
    "CONTRACT",
    "TEMPORARY",
    "INTERNSHIP",
    "VOLUNTEER",
    "OTHER",
]


class LinkedInProvider(JobBoardProvider):
    key = "linkedin"
    label = "LinkedIn"
    requires_credentials = False

    def organization_id(self) -> str:
        return str(self.config.get("linkedin_organization_id") or "").strip()

    def company_page(self) -> str:
        return str(self.config.get("linkedin_company_page") or "").strip()

    def build_apply_url(self, job) -> str:
        path = f"/careers/jobs/{quote(job.slug, safe='')}"
        query = urlencode({"src": self.connector.sourceLabel})
        return f"{settings.FRONTEND_URL.rstrip('/')}{path}?{query}"

    def _token(self):
        return self.credentials.get("access_token") or ""

    def _client_id(self) -> str:
        return str(
            self.config.get("linkedin_oauth_client_id")
            or self.config.get("client_id")
            or ""
        ).strip()

    def _client_secret(self):
        return (
            self.credentials.get("linkedin_oauth_client_secret")
            or self.credentials.get("client_secret")
            or ""
        )

    def _redirect_uri(self, request) -> str:
        override = str(self.config.get("linkedin_redirect_uri") or "").strip()
        if override:
            return override
        base = str(request.base_url).rstrip("/")
        return f"{base}/api/v1/job-boards/linkedin/callback"

    def _headers(self) -> dict:
        return {
            "Authorization": f"Bearer {self._token()}",
            "LinkedIn-Version": LINKEDIN_VERSION,
            "X-Restli-Protocol-Version": "2.0.0",
            "Content-Type": "application/json",
        }

    def _job_element(self, job, operation: str) -> dict:
        org_id = self.organization_id()
        if not org_id:
            raise JobBoardProviderError(
                "LinkedIn company page not connected. Add your LinkedIn "
                "company page / organization ID in Settings → Job Boards."
            )
        element = {
            "externalJobPostingId": str(job.id),
            "jobPostingOperationType": operation,
            "title": job.title,
            "description": job.description or job.title,
            "location": job.location,
            "workplaceTypes": to_workplace_types(job.isRemote),
            "availability": "PUBLIC",
            "integrationContext": f"urn:li:organization:{org_id}",
            "companyApplyUrl": self.build_apply_url(job),
            "listedAt": int(job.createdAt.timestamp() * 1000),
        }
        emp = to_employment_type(job.contractType)
        if emp and emp in LINKEDIN_EMPLOYMENT:
            element["employmentType"] = [emp]
        exp = to_experience_level(job.experience)
        if exp:
            element["experienceLevel"] = [exp]
        salary = self._salary(job)
        if salary:
            element["salary"] = salary
        return element

    def _salary(self, job):
        low = _as_int(getattr(job, "salaryMin", None))
        high = _as_int(getattr(job, "salaryMax", None))
        if low is None and high is None:
            return None
        currency = (
            str(getattr(job, "salaryCurrency", None) or "").strip().upper() or "USD"
        )
        period = to_salary_period(getattr(job, "salaryFrequency", None))
        if low is not None and high is not None and low != high:
            return {
                "salaryAmountRange": {
                    "end": {"amount": high, "currencyCode": currency},
                    "start": {"amount": low, "currencyCode": currency},
                },
                "period": period,
                "type": "BASE_SALARY",
            }
        amount = low if low is not None else high
        return {
            "salaryAmountList": [
                {"amount": amount, "currencyCode": currency}
            ],
            "period": period,
            "type": "BASE_SALARY",
        }

    async def post(self, job):
        if not self._token() or not self.organization_id():
            raise JobBoardProviderError(
                "LinkedIn is not connected yet. Open Settings → Job Boards → "
                "LinkedIn, connect your company page, then retry. Auto-posting "
                "also requires LinkedIn partner access (Apply Connect)."
            )
        url = f"{LINKEDIN_API_BASE}/v2/simpleJobPosting"
        payload = {"elements": [self._job_element(job, "CREATE")]}
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                resp = await client.post(url, headers=self._headers(), json=payload)
        except httpx.HTTPError as exc:
            raise JobBoardProviderError(f"LinkedIn request failed: {exc}")

        body = _decode(resp)
        if resp.status_code >= 300:
            detail = _error_detail(body)
            logger.warning(
                "LinkedIn SJP create failed %s: %s", resp.status_code, detail[:500]
            )
            raise JobBoardProviderError(
                f"LinkedIn rejected the posting ({resp.status_code}): {detail}"
            )

        external_url = self.company_page() or (
            f"https://www.linkedin.com/jobs/search/?keywords={quote(job.title)}"
        )
        return {
            "external_post_id": str(job.id),
            "external_url": external_url,
            "expires_at": _expiry(job),
            "meta": {
                "mode": "simple_job_posting",
                "response": body[:4000] if body else None,
            },
        }

    async def unpost(self, posting) -> None:
        if not self._token() or not self.organization_id():
            logger.info("No LinkedIn connection — skipping CLOSE (recorded as removed).")
            return
        job_id = posting.externalPostId or ""
        if not job_id:
            return
        url = f"{LINKEDIN_API_BASE}/v2/simpleJobPosting"
        payload = {
            "elements": [
                {
                    "externalJobPostingId": job_id,
                    "jobPostingOperationType": "CLOSE",
                    "integrationContext": f"urn:li:organization:{self.organization_id()}",
                }
            ]
        }
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                resp = await client.post(url, headers=self._headers(), json=payload)
            if resp.status_code >= 300:
                logger.warning(
                    "LinkedIn SJP close failed %s: %s",
                    resp.status_code,
                    _error_detail(_decode(resp))[:300],
                )
        except httpx.HTTPError as exc:
            logger.warning("LinkedIn close request failed: %s", exc)

    async def verify(self, posting) -> None:
        return None

    async def test(self):
        connected = bool(self._token())
        org = self.organization_id()
        if not org:
            return (
                False,
                "Add your LinkedIn company page / organization ID (Settings → Job Boards).",
            )
        if not connected:
            return (
                False,
                "LinkedIn OAuth not completed yet — connect your company page.",
            )
        return (
            True,
            "Connected. Auto-posting activates once LinkedIn grants partner "
            "(Apply Connect) access to this app.",
        )


class IndeedProvider(JobBoardProvider):
    """Indeed is surfaced as a free published channel through the jobs feed and
    the careers page crawler; the paid Employer API posting is kept as a stub."""

    key = "indeed"
    label = "Indeed"
    requires_credentials = True

    def build_apply_url(self, job) -> str:
        raise NotImplementedError


def _as_int(value):
    try:
        if value is None:
            return None
        return int(float(value))
    except (TypeError, ValueError):
        return None


def _decode(resp) -> dict:
    try:
        return resp.json()
    except Exception:
        return {}


def _error_detail(body: dict) -> str:
    if not body:
        return "no response body"
    if isinstance(body, dict):
        msg = (
            body.get("message")
            or body.get("errorMessage")
            or json.dumps(body.get("error", body))[:400]
        )
        if isinstance(msg, str):
            return msg[:400]
    return json.dumps(body)[:400]


def _expiry(job):
    try:
        from datetime import timedelta

        return job.createdAt + timedelta(days=180)
    except Exception:
        return None