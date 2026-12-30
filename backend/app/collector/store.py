"""Save postings, merging each with the same job seen elsewhere."""

import hashlib
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import asdict
from datetime import datetime

from app.collector.sources.base import Feed, RawPosting
from app.matching.eligibility import Eligibility, decide, decide_office
from app.matching.facts import read_facts, read_hours, read_pay
from app.matching.ranking import score
from app.matching.roles import match_role
from app.matching.skills import find_skills
from app.matching.text import normalise_company, normalise_title
from app.matching.workplace import REMOTE, UNSTATED, decide_employment, decide_workplace
from app.site_data import Hours, Job, Posting

# When sites disagree, the employer's own page wins, then boards in this order.
PRIORITY = {"himalayas": 2, "platsbanken": 2, "jobicy": 1, "arbeitnow": 1}
EMPLOYER = 3
KIND = ("workplace", "employment")
LIMITS = ("scope", "allowed_countries", "excluded_countries", "evidence", "timezone_note", "hours", "location_text")
OWN = ("id", "first_seen_at", "postings")


def priority(source: str) -> int:
    return PRIORITY.get(source, EMPLOYER)


def prepare(feed: Feed, raw: RawPosting, now: datetime) -> Job:
    """The job as this one listing describes it. Nothing is saved yet."""
    workplace, eligibility = classify(feed, raw)
    return Job(
        # The same listing always gets the same id, so notes find their job even if the data is rebuilt.
        id=hashlib.sha256(f"{feed.name}|{raw.external_id}".encode()).hexdigest()[:12],
        first_seen_at=now,
        postings=[Posting(source=feed.source, feed=feed.name, external_id=raw.external_id, url=raw.url)],
        **details(feed, raw, workplace),
        **limits(eligibility, raw),
    )


class JobBook:
    """The open jobs, with indexes so that thousands of listings can be matched quickly."""

    def __init__(self, jobs: Iterable[Job] = ()):
        self.jobs: list[Job] = []
        self._by_feed: defaultdict[str, dict[str, Job]] = defaultdict(dict)
        self._by_name: defaultdict[tuple[str, str], list[Job]] = defaultdict(list)
        for job in jobs:
            self._add(job)

    def ids_from(self, feed: str) -> set[str]:
        return set(self._by_feed.get(feed, ()))

    def close(self, feed: str, ids: Iterable[str]) -> None:
        """Take listings down. A job goes when its last listing does."""
        for external_id in ids:
            job = self._by_feed[feed].pop(external_id)
            job.postings = [p for p in job.postings if (p.feed, p.external_id) != (feed, external_id)]

    def open_jobs(self) -> list[Job]:
        return sorted((j for j in self.jobs if j.postings), key=lambda j: j.id)

    def save(self, found: Job) -> int:
        """Returns 1 when this is a job never seen before, otherwise 0."""
        [posting] = found.postings
        known = self._by_feed[posting.feed].get(posting.external_id)
        job = known or self._find_same(found)
        if job is None:
            self._add(found)
            return 1
        others = [p for p in job.postings if (p.feed, p.external_id) != (posting.feed, posting.external_id)]
        if known:
            job.postings = [p if p in others else posting for p in job.postings]
        else:
            job.postings.append(posting)
            self._by_feed[posting.feed][posting.external_id] = job

        leads = priority(posting.source) >= max((priority(p.source) for p in others), default=-1)
        changes = set(Job.model_fields) - set(OWN) - set(LIMITS) if leads else set()
        # Whichever site states these fills the gap.
        for name in KIND:
            if getattr(found, name) == UNSTATED and others:
                changes.discard(name)
            elif getattr(job, name) == UNSTATED:
                changes.add(name)
        # A named country beats "just says remote", whichever site it comes from.
        informative = found.scope != "unclear"
        if (leads and (informative or not others)) or (informative and job.scope == "unclear"):
            changes |= set(LIMITS)
        for name in changes:
            setattr(job, name, getattr(found, name))
        self._index_name(job)
        return 0

    def _add(self, job: Job) -> None:
        self.jobs.append(job)
        for p in job.postings:
            self._by_feed[p.feed][p.external_id] = job
        self._index_name(job)

    def _index_name(self, job: Job) -> None:
        same = self._by_name[name_of(job)]
        if not any(j is job for j in same):
            same.append(job)

    def _find_same(self, found: Job) -> Job | None:
        name = name_of(found)
        for job in reversed(self._by_name.get(name, [])):
            if not job.postings or name_of(job) != name:
                continue
            # Two listings on the same site are two jobs, for example one per country.
            if any(p.feed == found.postings[0].feed for p in job.postings):
                continue
            same_places = job.scope == found.scope and set(job.allowed_countries) == set(found.allowed_countries)
            if same_places or "unclear" in (job.scope, found.scope):
                return job
        return None


def name_of(job: Job) -> tuple[str, str]:
    return normalise_company(job.company), normalise_title(job.title)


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


def details(feed: Feed, raw: RawPosting, workplace: str) -> dict:
    match = match_role(raw.title)
    assert match is not None
    low, high, currency, period = pay_of(raw)
    return {
        "title": raw.title.strip(),
        "company": raw.company.strip(),
        "apply_url": raw.apply_url or raw.url,
        "role": match.role,
        "level": match.level,
        **kind_of_job(raw, workplace),
        "skills": find_skills(f"{raw.title}\n{raw.description}"),
        **asdict(read_facts(raw.description)),
        "posted_at": raw.posted_at,
        "salary_min": low,
        "salary_max": high,
        "salary_currency": currency,
        "salary_period": period,
        "salary_text": raw.salary_text,
        "salary_usd_year": None,  # worked out for every job at the end, with today's exchange rates
        "score": score(
            role=match.role,
            level=match.level,
            workplace=workplace,
            has_salary=bool(low or high or raw.salary_text),
            from_employer=feed.from_employer,
        ),
    }


def pay_of(raw: RawPosting) -> tuple[int | None, int | None, str | None, str | None]:
    """The site's own salary fields, or else a range written in the text."""
    if raw.salary_min or raw.salary_max:
        currency = (raw.salary_currency or "").upper()[:3] or None
        return raw.salary_min, raw.salary_max, currency, (raw.salary_period or "year").lower()
    if not raw.salary_text and (found := read_pay(raw.description)):
        return found.low, found.high, found.currency, found.period
    return None, None, None, None


def hours_of(note: str) -> Hours | None:
    found = read_hours(note)
    return Hours(**asdict(found)) if found.zone else None


def limits(eligibility: Eligibility, raw: RawPosting) -> dict:
    return {
        "scope": eligibility.scope,
        "allowed_countries": sorted(eligibility.allowed),
        "excluded_countries": sorted(eligibility.excluded),
        "evidence": eligibility.evidence,
        "timezone_note": eligibility.timezone_note,
        "hours": hours_of(eligibility.timezone_note),
        "location_text": "; ".join(dict.fromkeys(x for x in raw.locations if x))[:500],
    }
