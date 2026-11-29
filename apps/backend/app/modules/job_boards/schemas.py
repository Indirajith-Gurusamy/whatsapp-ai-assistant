"""Job board connector and posting schemas."""
import json
from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel


class ConnectorUpsertRequest(BaseModel):
    provider: str
    name: str
    source_label: str
    enabled: bool = True
    config: Dict[str, Any] = {}
    credentials: Dict[str, Any] = {}


class ConnectorOut(BaseModel):
    id: str
    provider: str
    provider_label: str
    name: str
    source_label: str
    enabled: bool
    config: Optional[Dict[str, Any]] = None
    credentials_masked: Optional[Dict[str, Any]] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class PostingOut(BaseModel):
    id: Optional[str] = None
    connector_id: str
    connector_name: str
    connector_provider: str
    provider_label: str
    source_label: str
    enabled: bool
    job_id: str
    external_post_id: Optional[str] = None
    external_url: Optional[str] = None
    status: str
    error_message: Optional[str] = None
    posted_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    last_synced_at: Optional[datetime] = None


class JobPostingsOut(BaseModel):
    items: List[PostingOut]


class PostResultOut(BaseModel):
    posted: int
    failed: int
    total: int


class UnpostResultOut(BaseModel):
    ok: bool
    status: str


class TestResultOut(BaseModel):
    ok: bool
    message: str


class TestRequest(BaseModel):
    provider: Optional[str] = None
    config: Optional[Dict[str, Any]] = None
    credentials: Optional[Dict[str, Any]] = None


def _json_default(value: Any):
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _dump_json(data) -> str:
    return json.dumps(data, default=_json_default)