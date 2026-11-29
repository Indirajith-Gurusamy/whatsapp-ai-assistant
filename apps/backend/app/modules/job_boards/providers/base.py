"""Provider interface for job board integrations."""
import abc
from typing import Optional


class JobBoardProviderError(Exception):
    """Raised when a provider cannot complete a posting action."""


class JobBoardProvider(abc.ABC):
    """Interface implemented by each external job board connector.

    `connector` is the JobBoardConnector Prisma row; `config` is its JSONB
    config dict; `credentials` is the decrypted credential dict.
    """

    key: str = ""
    label: str = ""
    requires_credentials: bool = False

    def __init__(self, connector, config: dict, credentials: dict):
        self.connector = connector
        self.config = config or {}
        self.credentials = credentials or {}

    @abc.abstractmethod
    def build_apply_url(self, job) -> str:
        """Absolute public URL applicants should be directed to."""
        raise NotImplementedError

    async def test(self):
        """Return (ok: bool, message: str)."""
        if self.requires_credentials and not self.credentials:
            return False, "Missing API credentials — add them below."
        return True, "Connected"

    async def post(self, job):
        """Post the job externally.

        Returns a dict with optional keys:
          external_post_id, external_url, expires_at (datetime), meta (dict)
        Raises JobBoardProviderError on failure.
        """
        raise JobBoardProviderError(f"{self.label} does not support API posting yet.")

    async def unpost(self, posting) -> None:
        """Remove an external posting. Default: no-op."""
        return None

    async def verify(self, posting) -> Optional[str]:
        """Return a new status ('SYNCED'/'EXPIRED'/'FAILED') or None if unchanged."""
        return None