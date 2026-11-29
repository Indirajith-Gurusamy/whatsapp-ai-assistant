"""Job boards API (authenticated)."""
from typing import List

from fastapi import APIRouter, Depends, Request
from fastapi.responses import RedirectResponse

from app.modules.auth.dependencies import get_current_user, require_role
from app.modules.job_boards.schemas import (
    ConnectorOut,
    ConnectorUpsertRequest,
    JobPostingsOut,
    PostResultOut,
    PostingOut,
    TestResultOut,
    UnpostResultOut,
)
from app.modules.job_boards.service import JobBoardService

router = APIRouter(prefix="/job-boards", tags=["Jobs"])

_MOD = Depends(require_role(["ADMIN", "HR", "MANAGER"]))


@router.get("/connectors", response_model=List[ConnectorOut])
async def list_connectors(current_user=_MOD):
    return await JobBoardService.list_connectors()


@router.post("/connectors", response_model=ConnectorOut, status_code=201)
async def create_connector(body: ConnectorUpsertRequest, current_user=_MOD):
    return await JobBoardService.create_connector(
        body.model_dump(), getattr(current_user, "id", None)
    )


@router.put("/connectors/{connector_id}", response_model=ConnectorOut)
async def update_connector(connector_id: str, body: ConnectorUpsertRequest, current_user=_MOD):
    return await JobBoardService.update_connector(
        connector_id, body.model_dump(), getattr(current_user, "id", None)
    )


@router.delete("/connectors/{connector_id}")
async def delete_connector(connector_id: str, current_user=_MOD):
    return await JobBoardService.delete_connector(connector_id)


@router.post("/connectors/{connector_id}/test", response_model=TestResultOut)
async def test_connector(connector_id: str, current_user=_MOD):
    return await JobBoardService.test_connector(connector_id)


@router.get("/jobs/{job_id}", response_model=JobPostingsOut)
async def job_postings(job_id: str, current_user=_MOD):
    result = await JobBoardService.postings_for_job(job_id)
    return {"items": result["items"]}


@router.post("/jobs/{job_id}/post", response_model=PostResultOut)
async def post_job(job_id: str, current_user=_MOD):
    return await JobBoardService.post_job(job_id)


@router.post("/jobs/{job_id}/unpost/{connector_id}", response_model=UnpostResultOut)
async def unpost_job(job_id: str, connector_id: str, current_user=_MOD):
    return await JobBoardService.unpost(job_id, connector_id)


@router.get("/linkedin/connect")
async def linkedin_connect(connector_id: str, request: Request, current_user=_MOD):
    url = await JobBoardService.begin_linkedin_connect(connector_id, request)
    return RedirectResponse(url)


@router.get("/linkedin/callback", include_in_schema=False, name="linkedin_oauth_callback")
async def linkedin_callback(code: str, state: str = "", request: Request = None):
    target = await JobBoardService.complete_linkedin_connect(code, state, request)
    return RedirectResponse(target)