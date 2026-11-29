"""Feed provider — marks a job as published on the public job feed (XML/JSON).

Aggregators such as Jooble/Indeed-feed/Jora ingest the feed endpoint, so
posting here means the job is present on the feed the board crawls.
"""
from urllib.parse import quote

from app.core.config import settings
from app.modules.job_boards.providers.base import JobBoardProvider


class FeedProvider(JobBoardProvider):
    key = "feed"
    label = "Job feed"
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
            "meta": {"mode": "feed"},
        }

    async def test(self):
        url = f"{settings.FRONTEND_URL.rstrip('/')}/api/careers/feed.xml"
        return True, f"Job will be visible on the public feed when published: {url}"