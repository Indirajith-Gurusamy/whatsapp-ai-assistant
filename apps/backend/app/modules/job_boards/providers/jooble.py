"""Jooble provider.

Jooble aggregates jobs from partner XML/JSON feeds rather than an employer
posting API, so posting marks the job as live on the public feed that should
be submitted to Jooble. An API key can be stored for future cross-checks.
"""
from urllib.parse import quote

from app.core.config import settings
from app.modules.job_boards.providers.base import JobBoardProvider


class JoobleProvider(JobBoardProvider):
    key = "jooble"
    label = "Jooble"
    requires_credentials = False

    def feed_path(self, job=None) -> str:
        base = "/api/careers/feed.xml"
        if job is not None:
            return f"{base}?job={quote(job.slug, safe='')}"
        return base

    def build_apply_url(self, job) -> str:
        return f"{settings.FRONTEND_URL.rstrip('/')}{self.feed_path(job)}"

    async def post(self, job):
        return {
            "external_post_id": job.slug,
            "external_url": f"{settings.FRONTEND_URL.rstrip('/')}{self.feed_path(job)}",
            "meta": {"mode": "jooble_feed"},
        }

    async def test(self):
        feed = f"{settings.FRONTEND_URL.rstrip('/')}/api/careers/feed.xml"
        hint = ""
        if self.credentials:
            hint = "Stored API key present."
        else:
            hint = "No API key needed to start — submit the feed URL to Jooble."
        return True, f"{hint} Feed to submit: {feed}"