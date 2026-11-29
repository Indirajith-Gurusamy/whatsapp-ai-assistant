"""Public careers page service (no auth)."""
import html
import json
import logging
import uuid as uuid_mod
from email.utils import format_datetime
from typing import Optional
from decimal import Decimal

from fastapi import HTTPException

from app.core.config import settings
from app.core.string_ids import sid, fire
from app.modules.job_boards.linkedin_fields import (
    to_experience_level,
    to_employment_type,
    salary_range,
    to_workplace_types,
)
from app.core.storage import storage, validate_resume_file
from app.db.client import get_db
from app.db.prisma import Json
from app.modules.candidates.service import CandidateService
from app.modules.activities.service import create_event_activity
from app.modules.settings.service import SettingsService
from app.modules.recruitment_fields.schemas import RESERVED_PREFIX
from app.modules.recruitment_fields.service import (
    RecruitmentFieldsService,
    _coerce_value,
)

logger = logging.getLogger(__name__)

FIELD_MAP = {
    "full_name": "fullName",
    "email": "email",
    "phone": "phone",
    "location": "location",
    "current_position": "currentPosition",
    "current_company": "currentCompany",
    "experience": "experience",
    "expected_salary": "expectedSalary_any",
    "linkedin_url": "linkedinUrl",
    "description": "description",
    "source": "source",
}

STRING_FIELDS = {
    "full_name",
    "email",
    "phone",
    "location",
    "current_position",
    "current_company",
    "experience",
    "linkedin_url",
    "description",
}

_FIELD_TO_STORE = {
    "current_position": "currentPosition",
    "current_company": "currentCompany",
}

WEIGHTS = {
    "full_name": 4,
    "email": 4,
    "phone": 2,
    "location": 1,
    "current_position": 2,
    "current_company": 1,
    "experience": 2,
    "description": 1,
    "linkedin_url": 1,
}


def _jobj(job, org_name: Optional[str] = None) -> dict:
    return {
        "id": sid(job.id),
        "title": job.title,
        "slug": job.slug,
        "description": job.description,
        "location": job.location,
        "is_remote": job.isRemote,
        "contract_type": job.contractType,
        "experience": job.experience,
        "salary_currency": job.salaryCurrency,
        "salary_min": float(job.salaryMin) if job.salaryMin is not None else None,
        "salary_max": float(job.salaryMax) if job.salaryMax is not None else None,
        "salary_frequency": job.salaryFrequency,
        "salary_negotiable": job.salaryNegotiable,
        "headcount": job.headcount,
        "tags": job.tags if job.tags is not None else [],
        "organization_id": job.organizationId,
        "organization_name": org_name,
        "career_page_url": job.careerPageUrl,
        "created_at": job.createdAt,
    }


class CareersService:
    @staticmethod
    async def _settings(db) -> dict:
        try:
            return await SettingsService(db).get_settings("RECRUITMENT")
        except Exception as e:
            logger.warning("Could not load recruitment settings: %s", e)
            return {}

    @staticmethod
    async def run_ai_after_apply(candidate_id: str, job_id: str) -> None:
        """Queue AI parse + screen for a fresh submission.

        The worker pool processes it in the background, so the submission
        response is never blocked by LLM work — just the cost of an in-memory
        enqueue. Returns immediately.
        """
        from app.modules.ai.scheduler import enqueue_after_apply

        enqueue_after_apply(candidate_id, job_id)

    @staticmethod
    async def settings() -> dict:
        db = await get_db()
        s = await CareersService._settings(db)
        form_fields = []
        try:
            form_fields = json.loads(s.get("apply_form_fields") or "[]")
        except json.JSONDecodeError:
            form_fields = []
        return {
            "enabled": (s.get("careers_page_enabled", "true").lower() == "true"),
            "company_name": s.get("company_name", ""),
            "company_logo_url": s.get("company_logo_url", ""),
            "careers_url": s.get("careers_url", "/careers"),
            "about_message": s.get("about_message", ""),
            "notification_email": s.get("notification_email", ""),
            "apply_form_fields": form_fields,
            "success_message": (
                s.get("apply_success_message") or "Application submitted successfully."
            ),
            "already_applied_message": (
                s.get("apply_already_applied_message")
                or "Your application has already been received."
            ),
            "resume_note": (
                s.get("apply_resume_note") or "Your resume was received successfully."
            ),
            "require_consent": (s.get("require_consent", "false").lower() == "true"),
            "consent_message": s.get("consent_message", ""),
            "privacy_policy_url": s.get("privacy_policy_url", ""),
            "custom_fields": await RecruitmentFieldsService.active_apply_fields(
                ["CANDIDATE"]
            ),
        }

    @staticmethod
    async def list_jobs() -> dict:
        db = await get_db()
        rows = await db.job.find_many(
            where={"isPublished": True},
            order={"createdAt": "desc"},
            include={"organization": True},
        )
        jobs = [
            _jobj(job, job.organization.name if job.organization else None)
            for job in rows
        ]
        return {"jobs": jobs, "total": len(jobs)}

    @staticmethod
    async def job_by_slug(slug: str) -> dict:
        db = await get_db()
        job = await db.job.find_first(
            where={"slug": slug},
            include={"organization": True},
        )
        if not job or not job.isPublished:
            raise HTTPException(status_code=404, detail="Job not found")
        return _jobj(job, job.organization.name if job.organization else None)

    @staticmethod
    async def apply(slug: str, form: dict, resume_file=None, source=None) -> dict:
        """Create/attach a candidate and match from a public application.

        `form` is a dict of string field -> value. `resume_file` is
        (filename, content_type, bytes) or None. `source` is an optional
        board source label (validated against enabled job board connectors).
        """
        db = await get_db()
        s = await CareersService._settings(db)
        if s.get("careers_page_enabled", "true").lower() != "true":
            raise HTTPException(status_code=404, detail="Careers page is disabled")

        job = await db.job.find_first(where={"slug": slug})
        if not job or not job.isPublished:
            raise HTTPException(status_code=404, detail="Job not found")

        full_name = str(form.get("full_name", "")).strip()
        email = str(form.get("email", "")).strip()
        if not full_name:
            raise HTTPException(status_code=400, detail="Full name is required")
        if not email:
            raise HTTPException(status_code=400, detail="Email is required")

        source_label = "Careers Page"
        hint = source or str(form.get("src") or "").strip()
        if hint and hint != "Careers Page":
            from app.modules.job_boards.service import JobBoardService

            resolved = await JobBoardService.resolve_source_label(hint)
            if resolved:
                source_label = resolved

        candidate_data = {k: (str(form.get(k, "")).strip() if form.get(k) else None) for k in STRING_FIELDS}
        consent = str(form.get("consent", "")).lower() in ("on", "true", "yes", "1")
        candidate_data["consent"] = consent or s.get("require_consent", "false").lower() != "true"
        candidate_data["email_consent"] = consent
        candidate_data["source"] = source_label

        # Route custom form fields (keys prefixed `cf_<code>`) to the candidate.
        active_custom = await db.recruitmentfield.find_many(
            where={
                "entity": "CANDIDATE",
                "isActive": True,
                "showInApply": True,
            }
        )
        custom_by_code = {d.code: d for d in active_custom}
        custom_candidate: dict = {}
        custom_answers: dict = {}
        for k, v in list(form.items()):
            if k.startswith(RESERVED_PREFIX):
                code = k[len(RESERVED_PREFIX):]
                d = custom_by_code.get(code)
                if not d:
                    continue
                coerced = _coerce_value(d.fieldType, v)
                custom_candidate[code] = coerced
        if custom_candidate:
            candidate_data["custom_fields"] = custom_candidate

        result = await CandidateService.get_or_create_by_email(db, candidate_data)
        candidate = result["candidate"]

        existing = await db.match.find_first(
            where={"candidateId": candidate.id, "jobId": job.id}
        )
        if not existing:
            stage = await db.jobpipelinestage.find_first(
                where={"pipelineId": job.pipelineId, "isFinal": False} if job.pipelineId else {"isFinal": False},
                order={"rank": "asc"},
            )
            if not stage:
                stage = await db.jobpipelinestage.find_first(order={"rank": "asc"})
            if not stage:
                raise HTTPException(status_code=400, detail="No pipeline configured")

            answers = {
                k: str(v)
                for k, v in form.items()
                if v
                and k not in STRING_FIELDS
                and k != "resume"
                and k != "consent"
                and not k.startswith(RESERVED_PREFIX)
            }
            answers = answers or None
            match_payload = {
                "candidateId": candidate.id,
                "jobId": job.id,
                "stageId": stage.id,
                "stageName": stage.name,
                "isActive": True,
                "source": source_label,
            }
            if answers:
                match_payload["answers"] = Json(answers)
            match_row = await db.match.create(data=match_payload)
            log_action = (
                f"Applied via careers page to {job.title}"
                if source_label == "Careers Page"
                else f"Applied via {source_label} to {job.title}"
            )
            fire(
                db.recruitmentlog.create(
                    data={
                        "actorId": None,
                        "action": log_action,
                        "entityType": "candidate",
                        "entityId": candidate.id,
                        "candidateId": candidate.id,
                        "jobId": job.id,
                    }
                )
            )
            fire(
                create_event_activity(
                    db,
                    title=log_action,
                    candidate_id=candidate.id,
                    job_id=job.id,
                )
            )
            already_applied = False
        else:
            already_applied = True

        uploaded = None
        if resume_file:
            filename, content_type, content = resume_file
            ext = validate_resume_file(filename, content_type, len(content))
            path = f"candidates/{candidate.id}/{uuid_mod.uuid4().hex}{ext}"
            await storage.upload(path, content, content_type)
            await db.candidate.update(
                where={"id": candidate.id},
                data={"resumeUrl": path, "resumeFileName": filename},
            )
            if not already_applied:
                await db.match.update(
                    where={"id": match_row.id},
                    data={"resumeUrl": path, "resumeFileName": filename},
                )
            uploaded = {"filename": filename}

        return {
            "created": result["created"] or (not already_applied),
            "already_applied": already_applied,
            "candidate_reference": candidate.reference,
            "candidate_id": sid(candidate.id),
            "job_id": sid(job.id),
            "resume_uploaded": bool(uploaded),
            "message": (
                "Your application has already been received."
                if already_applied
                else "Application submitted successfully."
            ),
        }

    @staticmethod
    async def _feed_settings(db) -> dict:
        s = await CareersService._settings(db)
        return {
            "company_name": s.get("company_name") or "Careers",
            "about_message": s.get("about_message") or "Latest job openings.",
            "careers_url": s.get("careers_url") or "/careers",
            "notification_email": s.get("notification_email") or "",
        }

    @staticmethod
    async def _feed_jobs(db):
        return await db.job.find_many(
            where={"isPublished": True},
            include={"organization": True},
            order={"createdAt": "desc"},
        )

    @staticmethod
    async def feed_xml() -> str:
        from datetime import datetime, timezone

        db = await get_db()
        cfg = await CareersService._feed_settings(db)
        jobs = await CareersService._feed_jobs(db)
        base = settings.FRONTEND_URL.rstrip("/")
        link = f"{base}{cfg['careers_url']}"

        def esc(value: str) -> str:
            return html.escape(str(value), quote=True) if value else ""

        items = []
        for job in jobs:
            apply_url = f"{base}/careers/jobs/{esc(job.slug)}"
            meta = " · ".join(
                filter(
                    None,
                    [
                        job.location,
                        CareersService._money(job),
                        job.contractType,
                        job.experience,
                    ],
                )
            )
            description = meta or job.title
            if job.description:
                body = html.escape(job.description, quote=False)[:400]
                description = f"{esc(meta)}<br/>{body}" if meta else body
            pub = format_datetime(
                job.createdAt.astimezone(timezone.utc)
                if getattr(job.createdAt, "tzinfo", None)
                else job.createdAt.replace(tzinfo=timezone.utc)
            )
            org = job.organization.name if job.organization else None
            items.append(
                "".join(
                    [
                        "<item>",
                        f"<title>{esc(job.title)}</title>",
                        f"<link>{apply_url}</link>",
                        f'<guid isPermaLink="false">{esc(job.slug)}</guid>',
                        f"<pubDate>{esc(pub)}</pubDate>",
                        f"<description>{description}</description>",
                        f"<company>{esc(org or cfg['company_name'])}</company>",
                        "</item>",
                    ]
                )
            )
        xml = "".join(
            [
                '<?xml version="1.0" encoding="UTF-8"?>',
                '<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">',
                "<channel>",
                f"<title>{esc(cfg['company_name'])}</title>",
                f"<link>{esc(link)}</link>",
                f"<description>{esc(cfg['about_message'])}</description>",
                *items,
                "</channel>",
                "</rss>",
            ]
        )
        return xml

    @staticmethod
    async def feed_json() -> str:
        db = await get_db()
        cfg = await CareersService._feed_settings(db)
        jobs = await CareersService._feed_jobs(db)
        base = settings.FRONTEND_URL.rstrip("/")
        items = []
        for job in jobs:
            slug_esc = html.escape(job.slug, quote=True)
            apply_url = f"{base}/careers/jobs/{slug_esc}"
            meta = " · ".join(
                filter(
                    None,
                    [
                        job.location,
                        CareersService._money(job),
                        job.contractType,
                        job.experience,
                    ],
                )
            )
            content = meta
            if job.description:
                content = (f"{meta}<br/>" if meta else "") + html.escape(
                    job.description, quote=False
                )
            items.append(
                {
                    "id": job.slug,
                    "url": apply_url,
                    "title": job.title,
                    "content_html": content,
                    "date_published": job.createdAt.isoformat(),
                    "organization": (job.organization.name if job.organization else None)
                    or cfg["company_name"],
                }
            )
        return json.dumps(
            {
                "version": "https://jsonfeed.org/version/1",
                "title": cfg["company_name"],
                "home_page_url": f"{base}{cfg['careers_url']}",
                "description": cfg["about_message"],
                "items": items,
            },
            ensure_ascii=False,
        )

    @staticmethod
    async def jobs_sitemap() -> str:
        """Standard sitemap listing only canonical job posting URLs (jobs sitemap)."""
        db = await get_db()
        s = await CareersService._settings(db)
        if s.get("careers_page_enabled", "true").lower() != "true":
            raise HTTPException(status_code=404, detail="Careers page is disabled")
        jobs = await CareersService._feed_jobs(db)
        base = settings.FRONTEND_URL.rstrip("/")
        of = "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">"
        urls = []
        for job in jobs:
            loc = f"{base}/careers/jobs/{html.escape(job.slug, quote=True)}"
            lastmod = job.updatedAt.isoformat() if getattr(job, "updatedAt", None) else None
            url = f"<url><loc>{html.escape(loc, quote=True)}</loc>"
            if lastmod:
                url += f"<lastmod>{html.escape(lastmod, quote=True)}</lastmod>"
            url += "</url>"
            urls.append(url)
        return "".join(
            [
                '<?xml version="1.0" encoding="UTF-8"?>',
                of,
                *urls,
                "</urlset>",
            ]
        )

    @staticmethod
    async def linkedin_xml() -> str:
        """LinkedIn Jobs XML feed (LinkedIn Jobs XML source format).

        Consumed by LinkedIn's automated job-posting ingestion ("Job
        Wrapping"): an admin connects this URL as a job source in LinkedIn
        Recruiter and every published job is picked up automatically. Job IDs
        are stable and match the careers page / other feeds so LinkedIn can
        deduplicate across hanging sources.
        """
        from datetime import datetime, timedelta, timezone

        db = await get_db()
        cfg = await CareersService._feed_settings(db)
        jobs = await CareersService._feed_jobs(db)
        base = settings.FRONTEND_URL.rstrip("/")

        def cdata(value: str) -> str:
            if value is None:
                return ""
            body = str(value).replace("]]>", "]]]]><![CDATA[>")
            return f"<![CDATA[{body}]]>"

        def date_mmddyy(dt) -> str:
            try:
                return dt.astimezone(timezone.utc).strftime("%m/%d/%Y")
            except Exception:
                return dt.strftime("%m/%d/%Y")

        def split_location(location: str):
            parts = [p.strip() for p in (location or "").split(",") if p.strip()]
            city = parts[0] if parts else ""
            state = parts[1] if len(parts) >= 3 else ""
            country = parts[-1] if len(parts) >= 2 else ""
            return city, state, country

        expected = 0
        job_xml = []
        for job in jobs:
            expected += 1
            org = job.organization.name if job.organization else None
            company = org or cfg["company_name"]
            apply_url = f"{base}/careers/jobs/{html.escape(job.slug, quote=True)}?src=LinkedIn"
            city, state, country = split_location(job.location)
            fields = [
                "<job>",
                f"<partnerJobId>{cdata(job.id)}</partnerJobId>",
                f"<company>{cdata(company)}</company>",
                f"<title>{cdata(job.title)}</title>",
                f"<description>{cdata(job.description)}</description>",
                f"<applyUrl>{cdata(apply_url)}</applyUrl>",
            ]
            if job.location:
                fields.append(f"<location>{cdata(job.location)}</location>")
            if city:
                fields.append(f"<city>{cdata(city)}</city>")
            if state:
                fields.append(f"<state>{cdata(state)}</state>")
            if country:
                fields.append(f"<country>{cdata(country)}</country>")
            exp = to_experience_level(job.experience)
            if exp:
                fields.append(f"<experienceLevel>{cdata(exp)}</experienceLevel>")
            jt = to_employment_type(job.contractType)
            if jt:
                fields.append(f"<jobtype>{cdata(jt)}</jobtype>")
            salary = salary_range(job)
            if salary:
                low, high, currency, period = salary
                low = low if low is not None else high
                high = high if high is not None else low
                fields.append(
                    "<salaries><salary>"
                    f"<highEnd><amount>{cdata(high)}</amount><currencyCode>{cdata(currency)}</currencyCode></highEnd>"
                    f"<lowEnd><amount>{cdata(low)}</amount><currencyCode>{cdata(currency)}</currencyCode></lowEnd>"
                    f"<period>{cdata(period)}</period><type>BASE_SALARY</type>"
                    "</salary></salaries>"
                )
            wpt = to_workplace_types(job.isRemote)
            if wpt:
                fields.append(f"<workplaceTypes>{cdata(wpt[0])}</workplaceTypes>")
            fields.append("<jobPostingAvailability>PUBLIC</jobPostingAvailability>")
            fields.append(f"<listDate>{cdata(date_mmddyy(job.createdAt))}</listDate>")
            try:
                expires = job.createdAt + timedelta(days=30)
                fields.append(f"<expirationDate>{cdata(date_mmddyy(expires))}</expirationDate>")
            except Exception:
                pass
            if cfg["notification_email"]:
                fields.append(f"<posterEmail>{cdata(cfg['notification_email'])}</posterEmail>")
            else:
                fields.append("<posterEmail/>")
            fields.append("</job>")
            job_xml.append("".join(fields))

        last_build = format_datetime(
            datetime.now(timezone.utc)
        )
        xml = "".join(
            [
                '<?xml version="1.0" encoding="UTF-8"?>',
                "<source>",
                f"<lastBuildDate>{html.escape(last_build, quote=True)}</lastBuildDate>",
                f"<publisherUrl>{cdata(base)}</publisherUrl>",
                f"<publisher>{cdata(cfg['company_name'])}</publisher>",
                f"<expectedJobCount><![CDATA[{expected}]]></expectedJobCount>",
                *job_xml,
                "</source>",
            ]
        )
        return xml

    @staticmethod
    async def linkedin_applications(payload: dict) -> dict:
        """Adapt LinkedIn Apply Connect webhook payloads to the board flow.

        LinkedIn posts a structured payload (jobId + applications); we flatten
        each application into the board-application shape. Source is resolved
        as the LinkedIn connector source label so candidates are attributed.
        """
        applications = payload.get("applications")
        if isinstance(applications, list):
            for app in applications:
                matched = CareersService._linkedin_application(app, payload)
                if matched:
                    try:
                        await CareersService.apply_from_board(matched)
                    except HTTPException as exc:
                        logger.warning("LinkedIn application create skipped: %s", exc.detail)
        else:
            matched = CareersService._linkedin_application(payload, payload)
            if matched:
                await CareersService.apply_from_board(matched)
        return {"processed": True}

    @staticmethod
    def _linkedin_application(app: dict, container: dict) -> Optional[dict]:
        def first(*keys):
            for k in keys:
                v = app.get(k)
                if v not in (None, "", "null"):
                    return v
            return None

        email = first("emailAddress", "email", "emailAddress_verified")
        first_name = first("firstName", "first_name") or ""
        last_name = first("lastName", "last_name") or ""
        full_name = first("fullName", "full_name") or f"{first_name} {last_name}".strip()
        if not email or not full_name:
            return None
        phone = first("phoneNumber", "phone") or ""
        phone = str(phone)[:20]
        location = first("location", "cityState") or ""
        job_key = str(
            container.get("partnerJobId")
            or container.get("job")
            or app.get("jobId")
            or ""
        ).strip()
        out = {"source": "LinkedIn", "job": job_key, "full_name": full_name, "email": email}
        if phone:
            out["phone"] = phone
        if location:
            out["location"] = location
        answer_text = first("answerText", "message", "whyInterested")
        if answer_text:
            out["message"] = str(answer_text)
        return out

    @staticmethod
    def _money(job) -> Optional[str]:
        try:
            if job.salaryMin is None and job.salaryMax is None:
                return None
            currency = job.salaryCurrency or ""
            freq = job.salaryFrequency or ""
            fmt = lambda v: f"{currency} {v:.0f}" if v else ""
            parts = []
            if job.salaryMin is not None:
                parts.append(fmt(float(job.salaryMin)))
            if job.salaryMax is not None:
                parts.append(fmt(float(job.salaryMax)))
            if not parts:
                return None
            label = "-".join(parts)
            return f"{label} per {freq}" if freq else label
        except Exception:
            return None

    @staticmethod
    async def apply_from_board(payload: dict) -> dict:
        """Create an application reported by an external job board (webhook)."""
        from app.modules.job_boards.service import JobBoardService

        source = str(payload.get("source") or "").strip()
        label = await JobBoardService.resolve_source_label(source)
        if not label:
            raise HTTPException(status_code=404, detail="Unknown or disabled job board source")
        job_key = str(payload.get("job") or "").strip()
        if not job_key:
            raise HTTPException(status_code=400, detail="Missing job slug/id")
        db = await get_db()
        job = await db.job.find_first(where={"slug": job_key})
        if not job:
            job = await db.job.find_first(where={"id": job_key})
        if not job or not job.isPublished:
            raise HTTPException(status_code=404, detail="Job not found")

        full_name = str(payload.get("full_name") or "").strip()
        email = str(payload.get("email") or "").strip()
        if not full_name:
            raise HTTPException(status_code=400, detail="Full name is required")
        if not email:
            raise HTTPException(status_code=400, detail="Email is required")

        form: dict = {"full_name": full_name, "email": email}
        for f in (
            "phone",
            "location",
            "current_position",
            "current_company",
            "experience",
            "linkedin_url",
        ):
            val = str(payload.get(f) or "").strip()
            if val:
                form[f] = val
        message = str(payload.get("message") or "").strip()
        if message:
            form["description"] = message

        custom_fields = payload.get("custom_fields") or {}
        if isinstance(custom_fields, dict):
            for code, val in custom_fields.items():
                if val is not None and str(val) != "":
                    form[f"{RESERVED_PREFIX}{code}"] = str(val)

        resume_url = str(payload.get("resume_url") or "").strip()
        result = await CareersService.apply(slug=job.slug, form=form, source=label)

        candidate_id = result.get("candidate_id")
        if resume_url and candidate_id:
            try:
                await db.candidate.update(
                    where={"id": candidate_id},
                    data={"resumeUrl": resume_url},
                )
                await db.match.update_many(
                    where={"candidateId": candidate_id, "jobId": job.id},
                    data={"resumeUrl": resume_url},
                )
            except Exception as exc:
                logger.warning("Could not attach board resume URL: %s", exc)
        return result