"""Remember what the list itself forgets: jobs that closed, and the skills in each day's new jobs."""

from collections import Counter
from datetime import datetime, timedelta

from app.matching.roles import match_role
from app.site_data import Closed, Job, NewSkills, Signals, SiteData, SkillDay

KEEP_CLOSED = timedelta(days=90)
KEEP_DAYS = 400
FRESH = timedelta(days=14)


def remember(signals: Signals, previous: SiteData | None, data: SiteData, feeds: set[str]) -> Signals:
    if previous is None:
        return signals  # on the first run every job is new, which says nothing
    now = data.runs[0].started_at
    today = now.date().isoformat()
    before, after = {j.id for j in previous.jobs}, {j.id for j in data.jobs}
    closed = [
        Closed(
            company=job.company,
            title=job.title,
            countries=job.allowed_countries,
            first_seen_on=job.first_seen_at.date().isoformat(),
            closed_on=today,
        )
        for job in previous.jobs
        # Not those dropped because a company or a title is no longer followed.
        if job.id not in after and match_role(job.title) and any(p.feed in feeds for p in job.postings)
    ]
    oldest = (now - KEEP_CLOSED).date().isoformat()
    days = {day.date: day for day in signals.days}
    day = days.setdefault(today, SkillDay(date=today, sources={}))
    for job in data.jobs:
        if job.id not in before and is_fresh(job, now):
            entry = day.sources.setdefault(job.postings[0].source, NewSkills(new=0, skills={}))
            entry.new += 1
            entry.skills = dict(Counter(entry.skills) + Counter(job.skills))
    return Signals(
        days=sorted(days.values(), key=lambda d: d.date)[-KEEP_DAYS:],
        closed=[c for c in [*signals.closed, *closed] if c.closed_on >= oldest],
    )


def is_fresh(job: Job, now: datetime) -> bool:
    return job.posted_at is not None and now - job.posted_at <= FRESH
