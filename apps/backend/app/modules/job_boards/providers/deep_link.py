"""Deep-link provider — no external API; tracks applicants via ?src= param."""
from urllib.parse import urlencode, quote

from app.core.config import settings
from app.modules.job_boards.providers.base import JobBoardProvider


class DeepLinkProvider(JobBoardProvider):
    key = "deep_link"
    label = "Deep link"
    requires_credentials = False

    def apply_url_template(self) -> str:
        return (self.config.get("apply_url_template") or "").strip() or "/careers/jobs/{slug}"

    def build_apply_url(self, job) -> str:
        template = self.apply_url_template()
        path = template.format(slug=quote(job.slug, safe=""))
        query = urlencode({"src": self.connector.sourceLabel})
        return f"{settings.FRONTEND_URL.rstrip('/')}{path}?{query}"

    async def post(self, job):
        return {
            "external_post_id": job.slug,
            "external_url": self.build_apply_url(job),
            "meta": {"mode": "deep_link"},
        }

    async def test(self):
        template = self.apply_url_template()
        if not template.startswith("/"):
            return False, "Apply URL template must be an absolute path (e.g. /careers/jobs/{slug})."
        return True, f"Apply URL: {self.build_apply_url(self._sample_job())}"

    def _sample_job(self):
        class _Job:
            slug = "example-job"
        return _Job()