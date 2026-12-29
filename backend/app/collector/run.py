"""The daily run: `python -m app.collector.run OUT [--previous URL_OR_FILE]`. Safe to run again at any time.

It starts from the file published last time, updates it from every feed, and writes the new file.
"""

import argparse
import logging
import os
import statistics
import sys
from collections.abc import Sequence
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pycountry

from app.collector.http import FeedError, make_client, request
from app.collector.sources.base import Feed, RawPosting
from app.collector.sources.companies import load_companies
from app.collector.sources.himalayas import Himalayas
from app.collector.sources.jobicy import Jobicy
from app.collector.store import save_posting
from app.matching.eligibility import requires_office
from app.matching.places import country_name
from app.matching.roles import match_role
from app.site_data import Country, Job, Run, SiteData
from app.site_data import Feed as FeedRecord

log = logging.getLogger("collector")

ACCEPT_DROP_AFTER = 3
KEEP_RUNS = 30
SEARCH_COUNTRIES = ["IN", "AE"]


def default_feeds() -> list[Feed]:
    # Employers first, so their own wording is in place before a job board repeats the job.
    return [*load_companies(), Himalayas(SEARCH_COUNTRIES, os.environ.get("HIMALAYAS_API_KEY", "")), Jobicy()]


def is_wanted(posting: RawPosting) -> bool:
    return posting.remote and match_role(posting.title) is not None and not requires_office(posting.description)


def looks_wrong(history: list[tuple[str, int]], fetched: int) -> str:
    """Say why a successful fetch is suspicious, or return an empty string."""
    useful = [(status, count) for status, count in history if status != "failed"]
    normal = [count for status, count in useful if status == "ok"][:5]
    if not normal:
        return ""
    usual = statistics.median(normal)
    dropped = (fetched == 0 and usual >= 1) or (usual >= 10 and fetched < usual / 2)
    recent = [status for status, _ in useful[: ACCEPT_DROP_AFTER - 1]]
    if not dropped or recent == ["suspicious"] * (ACCEPT_DROP_AFTER - 1):
        return ""
    return f"Returned {fetched} jobs, usually about {usual:.0f}. Nothing was marked closed."


def process_feed(
    client: httpx.Client, feed: Feed, postings: list[RawPosting], jobs: list[Job], history: list, now: datetime
) -> tuple[list[Job], int, int, str]:
    """Works on a copy, so a feed that breaks half way changes nothing."""
    jobs = [j.model_copy(deep=True) for j in jobs]
    warning = looks_wrong(history, len(postings))
    wanted = [p for p in postings if is_wanted(p)]
    new = sum(save_posting(jobs, feed, p, now) for p in wanted)

    seen = {p.external_id for p in wanted}
    missing = [p.external_id for j in jobs for p in j.postings if p.feed == feed.name and p.external_id not in seen]
    if missing and not warning:
        closed = set(missing)
        if not feed.complete:
            # Still listed but no longer wanted, for example because it became an office job.
            closed &= {p.external_id for p in postings}
            try:
                closed |= feed.find_closed(client, [x for x in missing if x not in closed])
            except FeedError as error:
                warning = f"Could not check which older jobs are closed: {error}"
        for job in jobs:
            job.postings = [p for p in job.postings if p.feed != feed.name or p.external_id not in closed]
    return jobs, new, len(wanted), warning


def collect(previous: SiteData | None, feeds: Sequence[Feed], client: httpx.Client | None) -> SiteData:
    started = datetime.now(UTC)
    # Jobs saved under older title rules are checked against the current ones.
    jobs = [j for j in previous.jobs if match_role(j.title)] if previous else []
    earlier = {f.feed: f for f in previous.feeds} if previous else {}
    records: list[FeedRecord] = []
    new_jobs = 0

    # A company removed from the list is no longer checked, so its listings are dropped.
    names = {f.name for f in feeds}
    for job in jobs:
        job.postings = [p for p in job.postings if p.feed in names]

    with ThreadPoolExecutor(max_workers=6) as pool:
        pending: list[tuple[Feed, Future[list[RawPosting]]]] = [(f, pool.submit(f.fetch, client)) for f in feeds]
        for feed, future in pending:
            before = earlier.get(feed.name)
            history = [(before.status, before.fetched), *before.history][:10] if before else []
            fetched = matched = 0
            try:
                postings = future.result()
                jobs, new, matched, error = process_feed(client, feed, postings, jobs, history, started)
                fetched, status = len(postings), "suspicious" if error else "ok"
                new_jobs += new
            except Exception as problem:  # one broken feed must never stop the others
                known = isinstance(problem, FeedError)
                if not known:
                    log.exception("Unexpected problem in %s", feed.name)
                error = (str(problem) if known else f"{type(problem).__name__}: {problem}")[:500]
                status = "failed"
            log.info("%s: %s, %d fetched, %d matched %s", feed.name, status, fetched, matched, error)
            records.append(
                FeedRecord(
                    source=feed.source,
                    feed=feed.name,
                    status=status,
                    fetched=fetched,
                    matched=matched,
                    error=error,
                    last_success_at=started if status == "ok" else before and before.last_success_at,
                    history=history,
                )
            )

    still_open = [j for j in jobs if j.postings]
    closed_jobs = (len(previous.jobs) if previous else 0) + new_jobs - len(still_open)
    statuses = {r.status for r in records}
    run = Run(
        started_at=started,
        finished_at=datetime.now(UTC),
        status="ok" if statuses <= {"ok"} else "failed" if statuses == {"failed"} else "partial",
        new_jobs=new_jobs,
        closed_jobs=closed_jobs,
    )
    return SiteData(
        runs=[run, *(previous.runs if previous else [])][:KEEP_RUNS],
        feeds=records,
        countries=sorted(
            (Country(code=c.alpha_2, name=country_name(c.alpha_2)) for c in pycountry.countries), key=lambda c: c.name
        ),
        jobs=sorted(still_open, key=lambda j: j.id),
    )


def load_previous(client: httpx.Client, place: str) -> SiteData | None:
    """None only when nothing was published yet. Any other problem stops the run and leaves the site as it is."""
    if not place.startswith("http"):
        path = Path(place)
        return SiteData.model_validate_json(path.read_bytes()) if path.exists() else None
    response = request(client, place, params={"at": int(datetime.now(UTC).timestamp())}, attempts=4)
    if response.status_code == 404:
        log.warning("Nothing published yet, so every job counts as new")
        return None
    response.raise_for_status()
    return SiteData.model_validate_json(response.content)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("--previous", default="", help="Where the last published file is")
    arguments = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    with make_client() as client:
        previous = load_previous(client, arguments.previous) if arguments.previous else None
        data = collect(previous, default_feeds(), client)
    run = data.runs[0]
    log.info("Run %s: %d jobs, %d new, %d closed", run.status, len(data.jobs), run.new_jobs, run.closed_jobs)
    if run.status == "failed":
        log.error("Every source failed, so the published site stays as it is")
        return 1
    arguments.out.parent.mkdir(parents=True, exist_ok=True)
    arguments.out.write_text(data.model_dump_json())
    return 0


if __name__ == "__main__":
    sys.exit(main())
