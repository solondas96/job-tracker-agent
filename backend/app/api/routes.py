from datetime import UTC, datetime, time
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

import pycountry
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import ColumnElement, Select, and_, case, func, literal, or_, select
from sqlalchemy.orm import Session, selectinload

from app import models
from app.api import schemas
from app.api.auth import require_app_header, require_session
from app.db import get_db
from app.matching.places import country_name
from app.models import FeedRun, Job, Posting, Run, TrackerEntry

router = APIRouter(prefix="/api", dependencies=[Depends(require_session), Depends(require_app_header)])
Db = Annotated[Session, Depends(get_db)]


def load_preferences(db: Session) -> models.Preferences:
    return db.get(models.Preferences, 1) or models.Preferences(
        id=1, home_country="IN", future_country="AE", timezone="Asia/Kolkata"
    )


def open_in(country: str) -> ColumnElement[bool]:
    return or_(
        and_(Job.scope == "worldwide", ~Job.excluded_countries.contains([country])),
        and_(Job.scope == "restricted", Job.allowed_countries.contains([country])),
    )


def label_for(country: str) -> ColumnElement[str]:
    return case(
        (Job.excluded_countries.contains([country]), literal("not_open")),
        (Job.scope == "worldwide", literal("worldwide")),
        (Job.scope == "unclear", literal("unclear")),
        (Job.allowed_countries.contains([country]), literal("open")),
        else_=literal("not_open"),
    )


def label_of(job: Job, country: str) -> str:
    if country in job.excluded_countries:
        return "not_open"
    if job.scope in ("worldwide", "unclear"):
        return job.scope
    return "open" if country in job.allowed_countries else "not_open"


def last_finished_run(db: Session) -> Run | None:
    return db.scalar(select(Run).where(Run.status.in_(("ok", "partial"))).order_by(Run.id.desc()).limit(1))


def new_since(db: Session, timezone: str) -> datetime:
    """Start of the day of the latest run, so running twice in a day keeps the morning's list."""
    run = last_finished_run(db)
    if run is None:
        return datetime.max.replace(tzinfo=UTC)
    zone = ZoneInfo(timezone)
    return datetime.combine(run.started_at.astimezone(zone).date(), time.min, zone)


def present(job: Job, preferences: models.Preferences, since: datetime) -> dict:
    future = preferences.future_country
    return {
        **{c.key: getattr(job, c.key) for c in Job.__table__.columns},
        "label": label_of(job, preferences.home_country),
        "open_in_future_country": bool(future) and label_of(job, future) in ("open", "worldwide"),
        "sources": [{"source": p.source, "url": p.url, "active": p.active} for p in job.postings],
        "is_new": job.first_seen_at >= since,
        "tracker": job.tracker and {c.key: getattr(job.tracker, c.key) for c in TrackerEntry.__table__.columns},
    }


def with_details(query: Select) -> Select:
    return query.options(selectinload(Job.postings), selectinload(Job.tracker))


@router.get("/jobs", tags=["jobs"])
def list_jobs(
    db: Db,
    new_only: bool = False,
    label: Annotated[list[schemas.Label] | None, Query()] = None,
    role: Annotated[list[schemas.Role] | None, Query()] = None,
    level: Annotated[list[schemas.Level] | None, Query()] = None,
    source: Annotated[list[schemas.Source] | None, Query()] = None,
    q: Annotated[str, Query(max_length=200)] = "",
    has_salary: bool = False,
    min_salary_usd: Annotated[int | None, Query(ge=0)] = None,
    open_in_future_country: bool = False,
    include_closed: bool = False,
    sort: Literal["best", "newest"] = "best",
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 25,
) -> schemas.JobPage:
    preferences = load_preferences(db)
    since = new_since(db, preferences.timezone)
    job_label = label_for(preferences.home_country)

    conditions = [job_label.in_(label or ["open", "worldwide"])]
    if not include_closed:
        conditions.append(Job.closed_at.is_(None))
    if new_only:
        conditions.append(Job.first_seen_at >= since)
    if role:
        conditions.append(Job.role.in_(role))
    if level:
        conditions.append(Job.level.in_(level))
    if source:
        conditions.append(Job.postings.any(Posting.source.in_(source)))
    if has_salary:
        conditions.append(or_(Job.salary_min.is_not(None), Job.salary_max.is_not(None), Job.salary_text != ""))
    if min_salary_usd:
        conditions.append(Job.salary_usd_year >= min_salary_usd)
    if open_in_future_country and preferences.future_country:
        conditions.append(open_in(preferences.future_country))
    for word in q.split()[:10]:
        conditions.append(or_(*(c.icontains(word, autoescape=True) for c in (Job.title, Job.company, Job.description))))

    total = db.scalar(select(func.count()).select_from(Job).where(*conditions)) or 0
    newest = func.coalesce(Job.posted_at, Job.first_seen_at).desc()
    order = [newest, Job.id.desc()] if sort == "newest" else [Job.score.desc(), newest, Job.id.desc()]
    jobs = db.scalars(
        with_details(select(Job)).where(*conditions).order_by(*order).offset((page - 1) * page_size).limit(page_size)
    ).all()
    items = [schemas.JobOut.model_validate(present(j, preferences, since)) for j in jobs]
    return schemas.JobPage(items=items, total=total, page=page, page_size=page_size)


def find_job(db: Session, job_id: int) -> Job:
    job = db.scalar(with_details(select(Job)).where(Job.id == job_id))
    if job is None:
        raise HTTPException(404, "This job does not exist")
    return job


def job_detail(db: Session, job: Job) -> schemas.JobDetail:
    preferences = load_preferences(db)
    data = present(job, preferences, new_since(db, preferences.timezone))
    data["allowed_countries"] = sorted(country_name(c) for c in job.allowed_countries)
    data["excluded_countries"] = sorted(country_name(c) for c in job.excluded_countries)
    return schemas.JobDetail.model_validate(data)


@router.get("/jobs/{job_id}", tags=["jobs"])
def get_job(db: Db, job_id: int) -> schemas.JobDetail:
    return job_detail(db, find_job(db, job_id))


@router.put("/jobs/{job_id}/tracker", tags=["tracker"])
def track_job(db: Db, job_id: int, body: schemas.TrackerIn) -> schemas.JobDetail:
    job = find_job(db, job_id)
    if job.tracker is None:
        job.tracker = TrackerEntry(**body.model_dump())
    else:
        for key, value in body.model_dump().items():
            setattr(job.tracker, key, value)
    db.commit()
    db.expire_all()
    return job_detail(db, find_job(db, job_id))


@router.delete("/jobs/{job_id}/tracker", tags=["tracker"], status_code=204)
def untrack_job(db: Db, job_id: int) -> None:
    entry = db.get(TrackerEntry, job_id)
    if entry:
        db.delete(entry)
        db.commit()


@router.get("/tracker", tags=["tracker"])
def list_tracked(db: Db) -> list[schemas.JobOut]:
    preferences = load_preferences(db)
    since = new_since(db, preferences.timezone)
    jobs = db.scalars(with_details(select(Job)).join(TrackerEntry).order_by(TrackerEntry.updated_at.desc()))
    return [schemas.JobOut.model_validate(present(j, preferences, since)) for j in jobs]


@router.get("/summary", tags=["status"])
def summary(db: Db) -> schemas.Summary:
    preferences = load_preferences(db)
    since = new_since(db, preferences.timezone)
    job_label = label_for(preferences.home_country)
    counts = dict(
        db.execute(
            select(job_label, func.count())
            .where(Job.first_seen_at >= since, Job.closed_at.is_(None))
            .group_by(job_label)
        ).all()
    )
    run = db.scalar(select(Run).where(Run.status != "running").order_by(Run.id.desc()).limit(1))
    return schemas.Summary(
        last_run=run and schemas.RunOut.model_validate(run, from_attributes=True),
        new_open=counts.get("open", 0) + counts.get("worldwide", 0),
        new_unclear=counts.get("unclear", 0),
    )


@router.get("/health/sources", tags=["status"])
def source_health(db: Db) -> schemas.Health:
    runs = db.scalars(select(Run).order_by(Run.id.desc()).limit(14)).all()
    finished = last_finished_run(db)
    failed = db.scalar(select(Run).where(Run.status == "failed").order_by(Run.id.desc()).limit(1))
    latest = max((r for r in (finished, failed) if r), key=lambda r: r.id, default=None)
    feeds: list[schemas.FeedHealth] = []
    if latest:
        last_success = dict(
            db.execute(
                select(FeedRun.feed, func.max(FeedRun.started_at)).where(FeedRun.status == "ok").group_by(FeedRun.feed)
            ).all()
        )
        rows = db.scalars(select(FeedRun).where(FeedRun.run_id == latest.id).order_by(FeedRun.feed))
        feeds = [
            schemas.FeedHealth(
                source=r.source,
                feed=r.feed,
                status=r.status,
                error=r.error,
                last_checked_at=r.started_at,
                last_success_at=last_success.get(r.feed),
                fetched=r.fetched,
                matched=r.matched,
            )
            for r in rows
        ]
    return schemas.Health(runs=[schemas.RunOut.model_validate(r, from_attributes=True) for r in runs], feeds=feeds)


@router.get("/preferences", tags=["preferences"])
def get_preferences(db: Db) -> schemas.Preferences:
    return schemas.Preferences.model_validate(load_preferences(db), from_attributes=True)


@router.put("/preferences", tags=["preferences"])
def save_preferences(db: Db, body: schemas.Preferences) -> schemas.Preferences:
    db.merge(models.Preferences(id=1, **body.model_dump()))
    db.commit()
    return body


@router.get("/countries", tags=["preferences"])
def countries() -> list[schemas.Country]:
    found = [schemas.Country(code=c.alpha_2, name=country_name(c.alpha_2)) for c in pycountry.countries]
    return sorted(found, key=lambda c: c.name)
