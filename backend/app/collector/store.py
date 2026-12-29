"""Save one posting, merging it with the same job seen elsewhere."""

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.collector.sources.base import Feed, RawPosting
from app.matching.eligibility import Eligibility, decide
from app.matching.ranking import salary_usd_year, score
from app.matching.roles import match_role
from app.matching.text import normalise_company, normalise_title
from app.models import Job, Posting

# When sites disagree, the employer's own page wins, then boards in this order.
PRIORITY = {"greenhouse": 3, "lever": 3, "ashby": 3, "himalayas": 2, "jobicy": 1, "remotive": 0}


def save_posting(session: Session, feed: Feed, raw: RawPosting, now: datetime) -> int:
    """Returns 1 when this is a job never seen before, otherwise 0."""
    eligibility = decide(
        site=feed.site,
        title=raw.title,
        locations=raw.locations,
        description=raw.description,
        worldwide_claim=raw.worldwide_claim,
    )
    posting = session.scalar(select(Posting).where(Posting.feed == feed.name, Posting.external_id == raw.external_id))
    if posting:
        job, created = posting.job, False
    else:
        job = find_same_job(session, feed, raw, eligibility)
        created = job is None
        if job is None:
            job = Job(first_seen_at=now, scope="unclear", closed_at=None)
            session.add(job)
        posting = Posting(source=feed.source, feed=feed.name, external_id=raw.external_id)
        job.postings.append(posting)

    posting.url = raw.url
    posting.last_seen_at = now
    posting.active = True
    job.last_seen_at = now
    job.closed_at = None

    others = [p for p in job.postings if p is not posting and p.active]
    best_other = max((PRIORITY[p.source] for p in others), default=-1)
    leads = created or PRIORITY[feed.source] >= best_other
    if leads:
        fill_details(job, feed, raw)
    # A named country beats "just says remote", whichever site it comes from.
    informative = eligibility.scope != "unclear"
    if (leads and (informative or not others)) or (informative and job.scope == "unclear"):
        fill_eligibility(job, eligibility, raw)
    session.flush()
    return int(created)


def find_same_job(session: Session, feed: Feed, raw: RawPosting, eligibility: Eligibility) -> Job | None:
    candidates = session.scalars(
        select(Job)
        .options(selectinload(Job.postings))
        .where(
            Job.company_norm == normalise_company(raw.company),
            Job.title_norm == normalise_title(raw.title),
        )
        .order_by(Job.closed_at.is_not(None), Job.id.desc())
    ).all()
    for job in candidates:
        if job.closed_at is not None:
            continue
        # Two listings on the same site are two jobs, for example one per country.
        if any(p.feed == feed.name and p.active for p in job.postings):
            continue
        same_places = job.scope == eligibility.scope and set(job.allowed_countries) == eligibility.allowed
        if same_places or "unclear" in (job.scope, eligibility.scope):
            return job
    return None


def fill_details(job: Job, feed: Feed, raw: RawPosting) -> None:
    match = match_role(raw.title)
    assert match is not None
    job.title = raw.title.strip()
    job.title_norm = normalise_title(raw.title)
    job.company = raw.company.strip()
    job.company_norm = normalise_company(raw.company)
    job.description = raw.description
    job.apply_url = raw.apply_url or raw.url
    job.role = match.role
    job.level = match.level
    job.posted_at = raw.posted_at
    job.salary_min = raw.salary_min
    job.salary_max = raw.salary_max
    has_range = bool(raw.salary_min or raw.salary_max)
    job.salary_currency = (raw.salary_currency or "").upper()[:3] or None if has_range else None
    job.salary_period = (raw.salary_period or "year").lower()[:12] if has_range else None
    job.salary_text = raw.salary_text
    job.salary_usd_year = salary_usd_year(raw.salary_min, raw.salary_max, job.salary_currency, job.salary_period)
    job.score = score(
        role=match.role,
        level=match.level,
        has_salary=has_range or bool(raw.salary_text),
        from_employer=feed.from_employer,
    )


def fill_eligibility(job: Job, eligibility: Eligibility, raw: RawPosting) -> None:
    job.scope = eligibility.scope
    job.allowed_countries = sorted(eligibility.allowed)
    job.excluded_countries = sorted(eligibility.excluded)
    job.evidence = eligibility.evidence
    job.timezone_note = eligibility.timezone_note
    job.location_text = "; ".join(x for x in raw.locations if x)[:500]
