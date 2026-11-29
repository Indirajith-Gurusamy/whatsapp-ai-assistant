"""Job board provider registry."""
from app.modules.job_boards.providers.base import (
    JobBoardProvider,
    JobBoardProviderError,
)
from app.modules.job_boards.providers.deep_link import DeepLinkProvider
from app.modules.job_boards.providers.feed import FeedProvider
from app.modules.job_boards.providers.jooble import JoobleProvider
from app.modules.job_boards.providers.linkedin_indeed import LinkedInProvider, IndeedProvider

PROVIDERS = {
    "deep_link": DeepLinkProvider,
    "feed": FeedProvider,
    "jooble": JoobleProvider,
    "linkedin": LinkedInProvider,
    "indeed": IndeedProvider,
}


def get_provider(provider_key: str):
    cls = PROVIDERS.get(provider_key)
    if cls is None:
        raise JobBoardProviderError(f"Unknown job board provider: {provider_key}")
    return cls


def provider_keys() -> list:
    return list(PROVIDERS.keys())