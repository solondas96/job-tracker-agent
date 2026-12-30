"""Save one posting, merging it with the same job seen elsewhere."""

import hashlib
from datetime import datetime

from app.collector.sources.base import Feed, RawPosting
from app.matching.eligibility import Eligibility, decide, decide_office
from app.matching.ranking import salary_usd_year, score
from app.matching.roles import match_role
from app.matching.skills import find_skills
from app.matching.text import normalise_company, normalise_title
from app.matching.workplace import REMOTE, UNSTATED, decide_employment, decide_workplace
from app.site_data import Job, Posting

# When sites disagree, the employer's own page wins, then boards in this order.
PRIORITY = {"greenhouse": 3, "lever": 3, "ashby": 3, "himalayas": 2, "jobicy": 1}


def save_posting(jobs: list[Job], feed: Feed, raw: RawPosting, now: datetime) -> int:
    """Returns 1 when this is a job never seen before, otherwise 0."""
    workplace, eligibility = classify(feed, raw)
    key = (feed.name, raw.external_id)
    job = next((j for j in jobs if any((p.feed, p.external_id) == key for p in j.postings)), None)
    known = job is not None
    if job is None:
        job = find_same_job(jobs, feed, raw, eligibility)
    posting = Posting(source=feed.source, feed=feed.name, external_id=raw.external_id, url=raw.url)
    if job is None:
        jobs.append(
            Job(
                # The same listing always gets the same id, so notes find their job even if the data is rebuilt.
                id=hashlib.sha256("|".join(key).encode()).hexdigest()[:12],
                first_seen_at=now,
                postings=[posting],
                **details(feed, raw, workplace),
                **limits(eligibility, raw),
            )
        )
        return 1

    others = [p for p in job.postings if (p.feed, p.external_id) != key]
    if known:
        job.postings = [posting if (p.feed, p.external_id) == key else p for p in job.postings]
    else:
        job.postings.append(posting)
    leads = PRIORITY[feed.source] >= max((PRIORITY[p.source] for p in others), default=-1)
    changes = details(feed, raw, workplace) if leads else {}
    # Whichever site states these fills the gap.
    for name, value in kind_of_job(raw, workplace).items():
        if value == UNSTATED and others:
            changes.pop(name, None)
        elif getattr(job, name) == UNSTATED:
            changes[name] = value
    # A named country beats "just says remote", whichever site it comes from.
    informative = eligibility.scope != "unclear"
    if (leads and (informative or not others)) or (informative and job.scope == "unclear"):
        changes |= limits(eligibility, raw)
    for name, value in changes.items():
        setattr(job, name, value)
    return 0


def classify(feed: Feed, raw: RawPosting) -> tuple[str, Eligibility]:
    workplace = decide_workplace(raw.workplace, raw.description)
    found = decide(
        site=feed.site,
        title=raw.title,
        locations=raw.locations,
        description=raw.description,
        worldwide_claim=raw.worldwide_claim,
    )
    return workplace, found if workplace == REMOTE else decide_office(workplace, raw.locations, found.timezone_note)


def kind_of_job(raw: RawPosting, workplace: str) -> dict[str, str]:
    return {"workplace": workplace, "employment": decide_employment(raw.employment, raw.title, raw.description)}


def find_same_job(jobs: list[Job], feed: Feed, raw: RawPosting, eligibility: Eligibility) -> Job | None:
    company, title = normalise_company(raw.company), normalise_title(raw.title)
    for job in reversed(jobs):
        if normalise_company(job.company) != company or normalise_title(job.title) != title:
            continue
        # Two listings on the same site are two jobs, for example one per country.
        if any(p.feed == feed.name for p in job.postings):
            continue
        same_places = job.scope == eligibility.scope and set(job.allowed_countries) == eligibility.allowed
        if same_places or "unclear" in (job.scope, eligibility.scope):
            return job
    return None


def details(feed: Feed, raw: RawPosting, workplace: str) -> dict:
    match = match_role(raw.title)
    assert match is not None
    has_range = bool(raw.salary_min or raw.salary_max)
    currency = (raw.salary_currency or "").upper()[:3] or None if has_range else None
    period = (raw.salary_period or "year").lower() if has_range else None
    return {
        "title": raw.title.strip(),
        "company": raw.company.strip(),
        "apply_url": raw.apply_url or raw.url,
        "role": match.role,
        "level": match.level,
        **kind_of_job(raw, workplace),
        "skills": find_skills(f"{raw.title}\n{raw.description}"),
        "posted_at": raw.posted_at,
        "salary_min": raw.salary_min,
        "salary_max": raw.salary_max,
        "salary_currency": currency,
        "salary_period": period,
        "salary_text": raw.salary_text,
        "salary_usd_year": salary_usd_year(raw.salary_min, raw.salary_max, currency, period),
        "score": score(
            role=match.role,
            level=match.level,
            workplace=workplace,
            has_salary=has_range or bool(raw.salary_text),
            from_employer=feed.from_employer,
        ),
    }


def limits(eligibility: Eligibility, raw: RawPosting) -> dict:
    return {
        "scope": eligibility.scope,
        "allowed_countries": sorted(eligibility.allowed),
        "excluded_countries": sorted(eligibility.excluded),
        "evidence": eligibility.evidence,
        "timezone_note": eligibility.timezone_note,
        "location_text": "; ".join(dict.fromkeys(x for x in raw.locations if x))[:500],
    }
