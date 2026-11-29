"""Public careers API (no authentication)."""
import json

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from starlette.datastructures import UploadFile as StarletteUploadFile

from app.modules.careers.service import CareersService

router = APIRouter(prefix="/careers", tags=["Careers (public)"])


@router.get("/feed.xml", include_in_schema=False)
async def job_feed_xml():
    return Response(content=await CareersService.feed_xml(), media_type="application/rss+xml; charset=utf-8")


@router.get("/feed.json", include_in_schema=False)
async def job_feed_json():
    return JSONResponse(content=json.loads(await CareersService.feed_json()))


@router.get("/jobs-sitemap.xml", include_in_schema=False)
async def jobs_sitemap():
    return Response(content=await CareersService.jobs_sitemap(), media_type="application/xml; charset=utf-8")


@router.get("/linkedin.xml", include_in_schema=False)
async def linkedin_feed():
    return Response(content=await CareersService.linkedin_xml(), media_type="application/xml; charset=utf-8")


@router.post("/linkedin/applications", include_in_schema=False)
async def linkedin_applications(body: dict, request: Request):
    return await CareersService.linkedin_applications(body)


@router.post("/job-board-applications", include_in_schema=False)
async def board_application(body: dict, request: Request):
    return await CareersService.apply_from_board(body)


@router.get("/settings")
async def get_settings():
    return await CareersService.settings()


@router.get("/jobs")
async def list_jobs():
    result = await CareersService.list_jobs()
    return result


@router.get("/jobs/{slug}")
async def get_job(slug: str):
    return await CareersService.job_by_slug(slug)


@router.post("/jobs/{slug}/apply")
async def apply_to_job(slug: str, request: Request):
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        form = await request.json()
        if not isinstance(form, dict):
            raise HTTPException(status_code=400, detail="Invalid request body")
        form = {str(k): (v if isinstance(v, (str, int, float)) else str(v)) for k, v in form.items()}
        resume_file = None
    else:
        form_data = await request.form()
        form = {}
        resume_file = None
        for key, value in form_data.items():
            if isinstance(value, StarletteUploadFile) and value.filename:
                if key != "resume":
                    continue
                content = await value.read()
                resume_file = (value.filename, value.content_type or "", content)
            else:
                form[key] = str(value)
    result = await CareersService.apply(slug, form, resume_file)
    if resume_file:
        await CareersService.run_ai_after_apply(
            result.get("candidate_id"),
            result.get("job_id"),
        )
    return result