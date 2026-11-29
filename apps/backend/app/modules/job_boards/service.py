"""Job board service — connector CRUD, posting lifecycle, feed attribution."""
import asyncio
import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import urlencode

import httpx
from fastapi import HTTPException

from app.core.config import settings
from app.core.encryption import (
    MASKED_SECRET_PLACEHOLDER,
    decrypt_value,
    encrypt_value,
)
from app.core.string_ids import sid
from app.db.client import get_db
from app.db.prisma import Json
from app.modules.job_boards.providers import get_provider, PROVIDERS
from app.modules.job_boards.providers.base import JobBoardProviderError

logger = logging.getLogger(__name__)

VERIFY_INTERVAL_SECONDS = 300


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _mask(d: Dict[str, Any]) -> Dict[str, Any]:
    return {k: MASKED_SECRET_PLACEHOLDER for k in (d or {})}


def _decrypt_credentials(raw: Optional[str]) -> Dict[str, str]:
    if not raw:
        return {}
    try:
        return json.loads(decrypt_value(raw))
    except Exception as exc:
        logger.warning("Could not decrypt credentials: %s", exc)
        return {}


def _provider_label(provider: str) -> str:
    return get_provider(provider).label


class JobBoardService:
    # ------------------------------------------------------------------
    # Connector CRUD
    # ------------------------------------------------------------------
    @staticmethod
    def _serialize_connector(row) -> dict:
        config = row.config if row.config is not None else {}
        creds = _decrypt_credentials(row.credentials)
        return {
            "id": sid(row.id),
            "provider": row.provider,
            "provider_label": _provider_label(row.provider),
            "name": row.name,
            "source_label": row.sourceLabel,
            "enabled": row.enabled,
            "config": config,
            "credentials_masked": _mask(creds),
            "created_at": row.createdAt,
            "updated_at": row.updatedAt,
        }

    @staticmethod
    async def list_connectors() -> List[dict]:
        db = await get_db()
        rows = await db.jobboardconnector.find_many(
            order={"createdAt": "asc"}
        )
        return [JobBoardService._serialize_connector(r) for r in rows]

    @staticmethod
    async def create_connector(data: dict, user_id: Optional[int]) -> dict:
        provider = data.get("provider", "")
        if provider not in PROVIDERS:
            raise HTTPException(status_code=400, detail=f"Unknown provider: {provider}")
        name = str(data.get("name") or "").strip()
        source_label = str(data.get("source_label") or "").strip()
        if not name or not source_label:
            raise HTTPException(status_code=400, detail="Name and source label are required")
        db = await get_db()
        dup = await db.jobboardconnector.find_first(
            where={"sourceLabel": source_label, "provider": provider}
        )
        if dup:
            raise HTTPException(status_code=400, detail="A connector with this source label already exists")
        row = await db.jobboardconnector.create(
            data={
                "provider": provider,
                "name": name,
                "sourceLabel": source_label,
                "enabled": bool(data.get("enabled", True)),
                "config": Json(data.get("config") or {}),
                "credentials": (
                    encrypt_value(json.dumps(data.get("credentials") or {}))
                    if data.get("credentials")
                    else None
                ),
                "createdById": user_id,
            }
        )
        return JobBoardService._serialize_connector(row)

    @staticmethod
    async def update_connector(connector_id: str, data: dict, user_id: Optional[int]) -> dict:
        db = await get_db()
        row = await db.jobboardconnector.find_first(where={"id": connector_id})
        if not row:
            raise HTTPException(status_code=404, detail="Connector not found")
        payload: dict = {}
        if "provider" in data and data["provider"]:
            if data["provider"] not in PROVIDERS:
                raise HTTPException(status_code=400, detail=f"Unknown provider: {data['provider']}")
            payload["provider"] = data["provider"]
        if "name" in data:
            payload["name"] = str(data["name"]).strip()
        if "source_label" in data:
            payload["sourceLabel"] = str(data["source_label"]).strip()
        if "enabled" in data:
            payload["enabled"] = bool(data["enabled"])
        if "config" in data and data["config"] is not None:
            merged = dict(row.config or {})
            merged.update(data["config"])
            payload["config"] = Json(merged)
        if "credentials" in data and data["credentials"]:
            merged = _decrypt_credentials(row.credentials)
            for k, v in data["credentials"].items():
                if v is None or v == "" or v == MASKED_SECRET_PLACEHOLDER:
                    continue
                merged[k] = str(v)
            payload["credentials"] = encrypt_value(json.dumps(merged)) if merged else None
        if "createdById" in data:
            payload["createdById"] = data["createdById"]
        if not payload:
            return JobBoardService._serialize_connector(row)
        updated = await db.jobboardconnector.update(
            where={"id": connector_id}, data=payload
        )
        return JobBoardService._serialize_connector(updated)

    @staticmethod
    async def delete_connector(connector_id: str) -> dict:
        db = await get_db()
        row = await db.jobboardconnector.find_first(where={"id": connector_id})
        if not row:
            raise HTTPException(status_code=404, detail="Connector not found")
        await db.jobboardposting.delete_many(where={"connectorId": connector_id})
        await db.jobboardconnector.delete(where={"id": connector_id})
        return {"deleted_id": sid(connector_id), "name": row.name}

    # ------------------------------------------------------------------
    # Provider helpers
    # ------------------------------------------------------------------
    @staticmethod
    def _provider_for(row):
        return get_provider(row.provider)(
            row, row.config or {}, _decrypt_credentials(row.credentials)
        )

    @staticmethod
    async def test_connector(connector_id: str) -> dict:
        db = await get_db()
        row = await db.jobboardconnector.find_first(where={"id": connector_id})
        if not row:
            raise HTTPException(status_code=404, detail="Connector not found")
        provider = JobBoardService._provider_for(row)
        try:
            ok, message = await provider.test()
        except Exception as exc:
            logger.warning("Connector test failed: %s", exc)
            ok, message = False, str(exc)
        return {"ok": ok, "message": message}

    # ------------------------------------------------------------------
    # LinkedIn OAuth connect
    # ------------------------------------------------------------------
    @staticmethod
    async def begin_linkedin_connect(connector_id: str, request) -> str:
        """Build the LinkedIn OAuth authorize URL for a linkedin connector."""
        db = await get_db()
        row = await db.jobboardconnector.find_first(where={"id": connector_id})
        if not row or row.provider != "linkedin":
            raise HTTPException(status_code=404, detail="LinkedIn connector not found")
        provider = JobBoardService._provider_for(row)
        client_id = provider._client_id()
        if not client_id:
            raise HTTPException(
                status_code=400,
                detail="LinkedIn OAuth Client ID is not configured yet. Add your "
                "LinkedIn developer app Client ID to the connector config, then "
                "reconnect.",
            )
        redirect_uri = provider._redirect_uri(request)
        state = f"{uuid.uuid4().hex}.{row.id}"
        params = urlencode(
            {
                "response_type": "code",
                "client_id": client_id,
                "redirect_uri": redirect_uri,
                "scope": "r_liteprofile r_emailaddress openid profile email",
                "state": state,
            }
        )
        return f"https://www.linkedin.com/oauth/v2/authorization?{params}"

    @staticmethod
    async def complete_linkedin_connect(code: str, state: str, request) -> str:
        """Exchange the LinkedIn OAuth code, store tokens, redirect to settings."""
        db = await get_db()
        state = state or ""
        dot = state.rfind(".")
        if dot <= 0 or dot == len(state) - 1:
            raise HTTPException(status_code=400, detail="Invalid OAuth state")
        connector_id = state[dot + 1 :]
        row = await db.jobboardconnector.find_first(where={"id": connector_id})
        if not row or row.provider != "linkedin":
            raise HTTPException(
                status_code=400, detail="LinkedIn connector not found for OAuth state"
            )
        provider = JobBoardService._provider_for(row)
        client_id = provider._client_id()
        client_secret = provider._client_secret()
        if not client_id or not client_secret:
            raise HTTPException(
                status_code=400,
                detail="LinkedIn client credentials are not configured on the connector.",
            )
        token_payload = {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": provider._redirect_uri(request),
            "client_id": client_id,
            "client_secret": client_secret,
        }
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                resp = await client.post(
                    "https://www.linkedin.com/oauth/v2/accessToken",
                    data=token_payload,
                )
            body = resp.json()
        except (httpx.HTTPError, ValueError) as exc:
            logger.warning("LinkedIn token exchange failed: %s", exc)
            raise HTTPException(status_code=502, detail="LinkedIn OAuth exchange failed")
        if resp.status_code >= 300:
            detail = body.get("error_description") or body.get("error") or "unknown error"
            logger.warning("LinkedIn OAuth error %s: %s", resp.status_code, detail)
            raise HTTPException(
                status_code=400, detail=f"LinkedIn OAuth failed: {detail}"
            )
        merged = _decrypt_credentials(row.credentials)
        merged["access_token"] = body.get("access_token")
        merged["expires_in"] = body.get("expires_in")
        merged["token_type"] = body.get("token_type")
        if body.get("refresh_token"):
            merged["refresh_token"] = body["refresh_token"]
        await db.jobboardconnector.update(
            where={"id": row.id},
            data={"credentials": encrypt_value(json.dumps(merged)) if merged else None},
        )
        frontend = settings.FRONTEND_URL.rstrip("/")
        return f"{frontend}/settings?tab=recruitment&linkedin=connected"

    # ------------------------------------------------------------------
    # Posting lifecycle
    # ------------------------------------------------------------------
    @staticmethod
    async def _do_post(job, connector, posting=None) -> dict:
        db = await get_db()
        provider = JobBoardService._provider_for(connector)
        if posting is None:
            posting = await db.jobboardposting.find_first(
                where={"connectorId": connector.id, "jobId": job.id}
            )
            if not posting:
                posting = await db.jobboardposting.create(
                    data={
                        "connectorId": connector.id,
                        "jobId": job.id,
                        "status": "PENDING",
                    }
                )
        try:
            result = provider.post(job)
            if asyncio.iscoroutine(result):
                result = await result
        except JobBoardProviderError as exc:
            await db.jobboardposting.update(
                where={"id": posting.id},
                data={
                    "status": "FAILED",
                    "errorMessage": str(exc),
                    "lastSyncedAt": _utcnow(),
                    "expiresAt": None,
                },
            )
            return {"ok": False, "status": "FAILED", "error": str(exc)}
        except Exception as exc:
            logger.error("Unexpected posting error for %s: %s", connector.provider, exc)
            await db.jobboardposting.update(
                where={"id": posting.id},
                data={
                    "status": "FAILED",
                    "errorMessage": f"{type(exc).__name__}: {exc}",
                    "lastSyncedAt": _utcnow(),
                    "expiresAt": None,
                },
            )
            return {"ok": False, "status": "FAILED", "error": str(exc)}

        data: dict = {
            "status": "SYNCED",
            "externalPostId": result.get("external_post_id"),
            "externalUrl": result.get("external_url"),
            "postedAt": _utcnow(),
            "lastSyncedAt": _utcnow(),
            "errorMessage": None,
            "expiresAt": result.get("expires_at"),
        }
        if result.get("meta"):
            data["rawResponse"] = Json(result["meta"])
        await db.jobboardposting.update(where={"id": posting.id}, data=data)
        return {"ok": True, "status": "SYNCED"}

    @staticmethod
    async def post_job(job_id: str) -> dict:
        db = await get_db()
        job = await db.job.find_first(where={"id": job_id})
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        if not job.isPublished:
            raise HTTPException(
                status_code=400,
                detail="Job must be published to the careers page before posting.",
            )
        connectors = await db.jobboardconnector.find_many(where={"enabled": True})
        posted = 0
        failed = 0
        for connector in connectors:
            posting = await db.jobboardposting.find_first(
                where={"connectorId": connector.id, "jobId": job.id}
            )
            if not posting:
                posting = await db.jobboardposting.create(
                    data={"connectorId": connector.id, "jobId": job.id, "status": "PENDING"}
                )
            res = await JobBoardService._do_post(job, connector, posting)
            if res["ok"]:
                posted += 1
            else:
                failed += 1
        return {
            "posted": posted,
            "failed": failed,
            "total": len(connectors),
        }

    @staticmethod
    async def unpost(job_id: str, connector_id: str) -> dict:
        db = await get_db()
        posting = await db.jobboardposting.find_first(
            where={"connectorId": connector_id, "jobId": job_id}
        )
        if not posting:
            raise HTTPException(status_code=404, detail="Posting not found")
        connector = await db.jobboardconnector.find_first(where={"id": connector_id})
        if connector:
            try:
                provider = JobBoardService._provider_for(connector)
                await provider.unpost(posting)
            except Exception as exc:
                logger.warning("Unpost failed for %s: %s", connector.provider, exc)
        await db.jobboardposting.update(
            where={"id": posting.id},
            data={
                "status": "REMOVED",
                "lastSyncedAt": _utcnow(),
                "expiresAt": None,
            },
        )
        return {"ok": True, "status": "REMOVED"}

    @staticmethod
    async def postings_for_job(job_id: str) -> dict:
        db = await get_db()
        connectors = await db.jobboardconnector.find_many(order={"createdAt": "asc"})
        rows = await db.jobboardposting.find_many(
            where={"jobId": job_id}, order={"createdAt": "asc"}
        )
        posting_map = {r.connectorId: r for r in rows}
        items = []
        for c in connectors:
            p = posting_map.get(c.id)
            items.append(
                {
                    "id": sid(p.id) if p else None,
                    "connector_id": sid(c.id),
                    "connector_name": c.name,
                    "connector_provider": c.provider,
                    "provider_label": _provider_label(c.provider),
                    "source_label": c.sourceLabel,
                    "enabled": c.enabled,
                    "job_id": sid(job_id),
                    "external_post_id": p.externalPostId if p else None,
                    "external_url": p.externalUrl if p else None,
                    "status": p.status if p else ("PENDING" if c.enabled else "DISABLED"),
                    "error_message": p.errorMessage if p else None,
                    "posted_at": p.postedAt if p else None,
                    "expires_at": p.expiresAt if p else None,
                    "last_synced_at": p.lastSyncedAt if p else None,
                }
            )
        return {"items": items}

    # ------------------------------------------------------------------
    # Job lifecycle hooks
    # ------------------------------------------------------------------
    @staticmethod
    async def sync_after_publish(job) -> None:
        try:
            db = await get_db()
            connectors = await db.jobboardconnector.find_many(where={"enabled": True})
            for c in connectors:
                try:
                    posting = await db.jobboardposting.find_first(
                        where={"connectorId": c.id, "jobId": job.id}
                    )
                    await JobBoardService._do_post(job, c, posting)
                except Exception as exc:
                    logger.warning("Post to %s failed: %s", c.name, exc)
        except Exception as exc:
            logger.warning("sync_after_publish failed: %s", exc)

    @staticmethod
    async def sync_after_unpublish(job) -> None:
        try:
            db = await get_db()
            rows = await db.jobboardposting.find_many(where={"jobId": job.id})
            for p in rows:
                try:
                    await JobBoardService.unpost(job.id, p.connectorId)
                except Exception as exc:
                    logger.warning("Unpost cleanup failed: %s", exc)
        except Exception as exc:
            logger.warning("sync_after_unpublish failed: %s", exc)

    @staticmethod
    async def sync_after_update(job) -> None:
        try:
            db = await get_db()
            rows = await db.jobboardposting.find_many(
                where={"jobId": job.id, "status": "SYNCED"}
            )
            now = _utcnow()
            for p in rows:
                connector = await db.jobboardconnector.find_first(
                    where={"id": p.connectorId}
                )
                if connector and connector.enabled:
                    await db.jobboardposting.update(
                        where={"id": p.id}, data={"lastSyncedAt": now}
                    )
        except Exception as exc:
            logger.warning("sync_after_update failed: %s", exc)

    # ------------------------------------------------------------------
    # Source attribution (trusted board labels)
    # ------------------------------------------------------------------
    @staticmethod
    async def resolve_source_label(source: Optional[str]) -> Optional[str]:
        if not source:
            return None
        source = str(source).strip()
        if not source or source == "Careers Page":
            return None
        db = await get_db()
        row = await db.jobboardconnector.find_first(
            where={"enabled": True, "sourceLabel": source}
        )
        return source if row else None

    # ------------------------------------------------------------------
    # Background worker
    # ------------------------------------------------------------------
    @staticmethod
    async def verify_cycle() -> None:
        db = await get_db()
        now = _utcnow()
        expired = await db.jobboardposting.find_many(
            where={"status": "SYNCED", "expiresAt": {"lt": now}}
        )
        for p in expired:
            await db.jobboardposting.update(
                where={"id": p.id},
                data={"status": "EXPIRED", "lastSyncedAt": now},
            )
            logger.info("Posting %s expired", p.id)
        failed = await db.jobboardposting.find_many(where={"status": "FAILED"})
        for p in failed:
            connector = await db.jobboardconnector.find_first(where={"id": p.connectorId})
            job = await db.job.find_first(where={"id": p.jobId})
            if not connector or not connector.enabled or not job or not job.isPublished:
                continue
            if p.lastSyncedAt and (now - p.lastSyncedAt).total_seconds() < VERIFY_INTERVAL_SECONDS:
                continue
            await JobBoardService._do_post(job, connector, p)


async def run_job_board_verify_job() -> None:
    """Periodically expire postings and retry failed ones."""
    await asyncio.sleep(20)
    while True:
        try:
            await JobBoardService.verify_cycle()
        except asyncio.CancelledError:
            logger.info("Job board verify job stopped")
            raise
        except Exception as exc:
            logger.error("Job board verify cycle failed: %s", exc)
        await asyncio.sleep(VERIFY_INTERVAL_SECONDS)