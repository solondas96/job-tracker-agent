"""The daily run: `python -m app.collector.run`. Safe to run again at any time."""

import logging
import statistics
import sys
from collections.abc import Sequence
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import UTC, datetime

import httpx
from sqlalchemy import exists, func, select, text, update
from sqlalchemy.orm import Session

from app.collector.http import FeedError, make_client
from app.collector.sources.base import Feed, RawPosting
from app.collector.sources.companies import load_companies
from app.collector.sources.himalayas import Himalayas
from app.collector.sources.jobicy import Jobicy
from app.collector.sources.remotive import Remotive
from app.collector.store import save_posting
from app.config import get_settings
from app.db import get_engine, new_session
from app.matching.eligibility import requires_office
from app.matching.roles import match_role
from app.models import FeedRun, Job, Posting, Preferences, Run

log = logging.getLogger("collector")

LOCK_KEY = 7_201_045  # any fixed number; stops two runs from overlapping
ACCEPT_DROP_AFTER = 3


def default_feeds(session: Session) -> list[Feed]:
    preferences = session.get(Preferences, 1) or Preferences(home_country="IN", future_country="AE")
    countries = [c for c in (preferences.home_country, preferences.future_country) if c]
    boards = [Himalayas(countries, get_settings().himalayas_api_key), Jobicy(), Remotive()]
    # Employers first, so their own wording is in place before a job board repeats the job.
    return [*load_companies(), *boards]


def is_wanted(posting: RawPosting) -> bool:
    return posting.remote and match_role(posting.title) is not None and not requires_office(posting.description)


def looks_wrong(session: Session, feed: str, fetched: int) -> str:
    """Say why a successful fetch is suspicious, or return an empty string."""
    history = session.execute(
        select(FeedRun.status, FeedRun.fetched)
        .where(FeedRun.feed == feed, FeedRun.status.in_(("ok", "suspicious")))
        .order_by(FeedRun.id.desc())
        .limit(10)
    ).all()
    normal = [row.fetched for row in history if row.status == "ok"][:5]
    if not normal:
        return ""
    usual = statistics.median(normal)
    dropped = (fetched == 0 and usual >= 1) or (usual >= 10 and fetched < usual / 2)
    recent = [row.status for row in history[: ACCEPT_DROP_AFTER - 1]]
    if not dropped or (len(recent) == ACCEPT_DROP_AFTER - 1 and set(recent) == {"suspicious"}):
        return ""
    return f"Returned {fetched} jobs, usually about {usual:.0f}. Nothing was marked closed."


def process_feed(session: Session, client: httpx.Client, run: Run, feed: Feed, postings: list[RawPosting]) -> FeedRun:
    now = datetime.now(UTC)
    warning = looks_wrong(session, feed.name, len(postings))
    wanted = [p for p in postings if is_wanted(p)]
    for posting in wanted:
        run.new_jobs += save_posting(session, feed, posting, now)
    session.flush()

    seen = {p.external_id for p in wanted}
    missing = [
        x
        for x in session.scalars(select(Posting.external_id).where(Posting.feed == feed.name, Posting.active))
        if x not in seen
    ]
    if missing and not warning:
        if feed.complete:
            closed = set(missing)
        else:
            try:
                closed = feed.find_closed(client, missing)
            except FeedError as error:
                closed, warning = set(), f"Could not check which older jobs are closed: {error}"
        session.execute(
            update(Posting).where(Posting.feed == feed.name, Posting.external_id.in_(closed)).values(active=False)
        )
    return FeedRun(
        run_id=run.id,
        source=feed.source,
        feed=feed.name,
        started_at=now,
        status="suspicious" if warning else "ok",
        fetched=len(postings),
        matched=len(wanted),
        error=warning,
    )


def close_finished_jobs(session: Session, now: datetime) -> int:
    still_listed = exists().where(Posting.job_id == Job.id, Posting.active)
    result = session.execute(update(Job).where(Job.closed_at.is_(None), ~still_listed).values(closed_at=now))
    return result.rowcount


def collect(session: Session, feeds: Sequence[Feed], client: httpx.Client) -> Run:
    # The lock is held, so anything still marked running was cut off.
    session.execute(update(Run).where(Run.status == "running").values(status="failed", finished_at=func.now()))
    run = Run(started_at=datetime.now(UTC), status="running", new_jobs=0, closed_jobs=0)
    session.add(run)
    session.commit()

    statuses = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        pending: list[tuple[Feed, Future[list[RawPosting]]]] = [
            (feed, pool.submit(feed.fetch, client)) for feed in feeds
        ]
        for feed, future in pending:
            started = datetime.now(UTC)
            try:
                record = process_feed(session, client, run, feed, future.result())
            except Exception as error:  # one broken feed must never stop the others
                session.rollback()
                if not isinstance(error, FeedError):
                    log.exception("Unexpected problem in %s", feed.name)
                message = str(error) if isinstance(error, FeedError) else f"{type(error).__name__}: {error}"
                record = FeedRun(
                    run_id=run.id,
                    source=feed.source,
                    feed=feed.name,
                    started_at=started,
                    status="failed",
                    fetched=0,
                    matched=0,
                    error=message[:500],
                )
            session.add(record)
            session.commit()
            statuses.append(record.status)
            log.info(
                "%s: %s, %d fetched, %d matched %s",
                feed.name,
                record.status,
                record.fetched,
                record.matched,
                record.error,
            )

    now = datetime.now(UTC)
    run.closed_jobs = close_finished_jobs(session, now)
    run.finished_at = now
    if statuses and all(s == "failed" for s in statuses):
        run.status = "failed"
    else:
        run.status = "ok" if all(s == "ok" for s in statuses) else "partial"
    session.commit()
    return run


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    with get_engine().connect() as lock:
        if not lock.scalar(text("select pg_try_advisory_lock(:key)"), {"key": LOCK_KEY}):
            log.warning("Another run is in progress, so this one stops")
            return 0
        lock.commit()
        with new_session() as session, make_client() as client:
            run = collect(session, default_feeds(session), client)
            log.info("Run %s: %d new, %d closed", run.status, run.new_jobs, run.closed_jobs)
            return 1 if run.status == "failed" else 0


if __name__ == "__main__":
    sys.exit(main())
