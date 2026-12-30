"""The daily run: `python -m app.collector.run OUT [--previous URL_OR_FILE]`. Safe to run again at any time.

It starts from the file published last time, updates it from every feed, and writes the new file.
"""

import argparse
import logging
import os
import random
import statistics
import sys
import time
from collections import Counter
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from zlib import crc32

import httpx
import pycountry
from pydantic import BaseModel

from app.collector.http import FeedError, make_client, request
from app.collector.profiles import add_closed, add_said, list_companies, read_companies
from app.collector.rates import read_rates
from app.collector.signals import remember
from app.collector.sources.arbeitnow import Arbeitnow
from app.collector.sources.base import Feed, RawPosting
from app.collector.sources.companies import load_boards, load_companies
from app.collector.sources.himalayas import Himalayas
from app.collector.sources.jobicy import Jobicy
from app.collector.sources.platsbanken import Platsbanken
from app.collector.sponsors import read_sponsors
from app.collector.store import JobBook, prepare
from app.matching.places import country_name
from app.matching.ranking import salary_usd_year
from app.matching.roles import match_role
from app.site_data import BoardGroup, Company, Country, Day, Job, Run, Signals, SiteData
from app.site_data import Feed as FeedRecord

log = logging.getLogger("collector")

ACCEPT_DROP_AFTER = 3
# Enough for two weeks, even with several changes published a day.
KEEP_RUNS = 100
KEEP_DAYS = 730
# For each kind of site, so that a slow one does not hold up the others.
WORKERS = 6
MANY_FAILED = 0.1
# Workable answers 500 requests, then refuses for a while, so its many boards take two weeks.
TWO_WEEKS = {"workable"}
# Seconds for boards found automatically. Any not reached keep their jobs and are read on another day.
READ_FOR = 25 * 60
FORGOTTEN = timedelta(days=365)
SEARCH_COUNTRIES = ["IN", "AE"]


def default_feeds() -> list[Feed]:
    # Employers first, so their own wording is in place before a job board repeats the job.
    boards = [
        Himalayas(SEARCH_COUNTRIES, os.environ.get("HIMALAYAS_API_KEY", "")),
        Jobicy(),
        Platsbanken(),
        Arbeitnow(),
    ]
    return [*load_companies(), *load_boards(), *boards]


def is_due(feed: Feed, busy: set[str], now: datetime) -> bool:
    """Boards found automatically are read every day while they have data jobs, and otherwise once a week or two."""
    days = 14 if feed.source in TWO_WEEKS else 7
    return not feed.found or feed.name in busy or crc32(feed.name.encode()) % days == now.toordinal() % days


def is_wanted(posting: RawPosting) -> bool:
    return match_role(posting.title) is not None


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


def worth_listing(feed: Feed, postings: list[RawPosting], now: datetime) -> list[RawPosting]:
    """One of each job a company lists several times over, and none that a forgotten board still shows years later."""
    kept: dict[tuple, RawPosting] = {}
    # The oldest is kept, so that a repeat added later does not replace the job people already know.
    for posting in sorted(postings, key=lambda p: (p.posted_at or now, p.external_id)):
        if feed.found and posting.posted_at and now - posting.posted_at > FORGOTTEN:
            continue
        kept.setdefault((posting.company, posting.title.strip().lower(), *sorted(posting.locations)), posting)
    return list(kept.values())


@dataclass
class Reading:
    fetched: int
    jobs: list[Job]
    listed: set[str]
    companies: dict[str, Company] = field(default_factory=dict)


def read(feed: Feed, client: httpx.Client | None, now: datetime) -> Reading:
    """Runs beside other feeds. One listing that cannot be understood fails the whole feed, and nothing is saved."""
    try:
        postings = feed.fetch(client)
    except FeedError as error:
        if feed.found and error.status in (404, 410):  # the company closed its board
            return Reading(0, [], set())
        raise
    wanted = worth_listing(feed, [p for p in postings if is_wanted(p)], now)
    return Reading(
        fetched=len(postings),
        jobs=[prepare(feed, p, now) for p in wanted],
        listed={p.external_id for p in postings},
        companies=read_companies(wanted),
    )


def read_in_time(
    feed: Feed, client: httpx.Client | None, now: datetime, stop_at: float, refusing: set[str]
) -> Reading | None:
    """Nothing when a board found automatically was not reached: out of time, or its site wants no more requests."""
    if feed.found and (time.monotonic() > stop_at or feed.source in refusing):
        return None
    try:
        return read(feed, client, now)
    except FeedError as error:
        if feed.found and error.status == 429:
            refusing.add(feed.source)
            return None
        raise


def apply(book: JobBook, feed: Feed, reading: Reading, history: list, client: httpx.Client | None) -> tuple[int, str]:
    """Returns how many jobs are new, and a warning."""
    warning = looks_wrong(history, reading.fetched)
    missing = book.ids_from(feed.name) - {j.postings[0].external_id for j in reading.jobs}
    closed = set() if warning else missing
    if closed and not feed.complete:
        # Still listed but no longer wanted, because its title changed.
        closed = missing & reading.listed
        try:
            closed |= feed.find_closed(client, sorted(missing - closed))
        except FeedError as error:
            warning = f"Could not check which older jobs are closed: {error}"
    book.close(feed.name, closed)
    return sum(book.save(job) for job in reading.jobs), warning


def collect(previous: SiteData | None, feeds: Sequence[Feed], client: httpx.Client | None) -> SiteData:
    started = datetime.now(UTC)
    names = {f.name for f in feeds}
    # Jobs saved under older title rules are checked against the current ones.
    old = [j for j in previous.jobs if match_role(j.title)] if previous else []
    # A company removed from the list is no longer checked, so its listings are dropped.
    for job in old:
        job.postings = [p for p in job.postings if p.feed in names]
    book = JobBook(j for j in old if j.postings)
    earlier = {f.feed: f for f in previous.feeds} if previous else {}
    busy = {p.feed for j in book.jobs for p in j.postings}
    # Before every board has had its first turn, all of them are due.
    waiting = None if previous is None or previous.waiting is None else set(previous.waiting)
    due = [f for f in feeds if waiting is None or f.name in waiting or is_due(f, busy, started)]
    records: list[FeedRecord] = []
    checked: Counter[str] = Counter()
    failed: Counter[str] = Counter()
    new_jobs = 0
    late: list[str] = []
    said: dict[str, Company] = {}

    # Those with jobs go before the rest.
    order = sorted(due, key=lambda f: (f.found, f.name not in busy, crc32(f.name.encode())))
    stop_at = time.monotonic() + READ_FOR
    refusing: set[str] = set()
    with ExitStack() as stack:
        pools = {s: stack.enter_context(ThreadPoolExecutor(WORKERS)) for s in {f.source for f in due}}
        running = {f.name: pools[f.source].submit(read_in_time, f, client, started, stop_at, refusing) for f in order}
        for feed in due:
            before = earlier.get(feed.name)
            history = [(before.status, before.fetched), *before.history][:10] if before else []
            fetched = matched = 0
            try:
                reading = running.pop(feed.name).result()
                if reading is None:
                    late.append(feed.name)
                    if before:
                        records.append(before)
                    continue
                fetched, matched = reading.fetched, len(reading.jobs)
                new, error = apply(book, feed, reading, history, client)
                add_said(said, reading.companies)
                status = "suspicious" if error else "ok"
                new_jobs += new
            except Exception as problem:  # one broken feed must never stop the others
                known = isinstance(problem, FeedError)
                if not known:
                    log.exception("Unexpected problem in %s", feed.name)
                error = (str(problem) if known else f"{type(problem).__name__}: {problem}")[:500]
                status = "failed"
            if feed.found:
                checked[feed.source] += 1
                failed[feed.source] += status == "failed"
            if matched or status != "ok" or not feed.found:
                log.info("%s: %s, %d fetched, %d matched %s", feed.name, status, fetched, matched, error)
            if feed.found and not book.ids_from(feed.name):
                continue  # only counted, see BoardGroup
            records.append(
                FeedRecord(
                    source=feed.source,
                    feed=feed.name,
                    found=feed.found,
                    status=status,
                    fetched=fetched,
                    matched=matched,
                    error=error,
                    last_success_at=started if status == "ok" else before and before.last_success_at,
                    history=history,
                )
            )

    if late:
        log.info("%d boards were not reached this time: %s", len(late), dict(Counter(x.split(":")[0] for x in late)))
    jobs = book.open_jobs()
    rates = read_rates(client, previous.rates if previous else {})
    for job in jobs:
        job.salary_usd_year = salary_usd_year(
            job.salary_min, job.salary_max, job.salary_currency, job.salary_period, rates
        )
    boards = [
        BoardGroup(
            source=source,
            total=total,
            checked=checked[source],
            failed=failed[source],
            with_jobs=sum(1 for r in records if r.found and r.source == source),
        )
        for source, total in sorted(Counter(f.source for f in feeds if f.found).items())
    ]
    run = Run(
        started_at=started,
        finished_at=datetime.now(UTC),
        status=run_status(records, checked.total(), failed.total()),
        new_jobs=new_jobs,
        closed_jobs=(len(previous.jobs) if previous else 0) + new_jobs - len(jobs),
    )
    return SiteData(
        runs=[run, *(previous.runs if previous else [])][:KEEP_RUNS],
        feeds=records,
        boards=boards,
        history=add_day(previous.history if previous else [], run, len(jobs)),
        rates=rates,
        waiting=late,
        countries=sorted(
            (Country(code=c.alpha_2, name=country_name(c.alpha_2)) for c in pycountry.countries), key=lambda c: c.name
        ),
        companies=list_companies(jobs, said, previous.companies if previous else [], read_sponsors(client)),
        jobs=jobs,
    )


def add_day(history: list[Day], run: Run, open_jobs: int) -> list[Day]:
    date = run.started_at.date().isoformat()
    # On the first day every job is new to the tracker, which says nothing about hiring.
    new, closed = (run.new_jobs, run.closed_jobs) if history else (0, 0)
    if history and history[-1].date == date:
        *history, today = history
        new, closed = new + today.new, closed + today.closed
    return [*history, Day(date=date, open=open_jobs, new=new, closed=closed)][-KEEP_DAYS:]


def run_status(records: list[FeedRecord], checked: int, failed: int) -> str:
    chosen = {r.status for r in records if not r.found}
    if chosen == {"failed"}:
        return "failed"
    # Among thousands of boards a few are always down, which is not worth a warning.
    return "ok" if chosen <= {"ok"} and failed <= checked * MANY_FAILED else "partial"


def signals_beside(place: str) -> str:
    """Kept next to the list itself: data/jobs.json and data/signals.json."""
    return (
        str(Path(place).with_name("signals.json")) if "://" not in place else place.rsplit("/", 1)[0] + "/signals.json"
    )


def load_previous[T: BaseModel](client: httpx.Client, place: str, model: type[T] = SiteData) -> T | None:
    """None only when nothing was published yet. Any other problem stops the run and leaves the site as it is."""
    if not place.startswith("http"):
        path = Path(place)
        return model.model_validate_json(path.read_bytes()) if path.exists() else None
    response = request(client, place, params={"at": int(datetime.now(UTC).timestamp())}, attempts=4)
    if response.status_code == 404:
        log.warning("%s is not published yet, so this run starts it", place)
        return None
    response.raise_for_status()
    return model.model_validate_json(response.content)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("--previous", default="", help="Where the last published file is")
    parser.add_argument(
        "--sample", type=int, help="Read only this many of the boards found automatically, for a quick test"
    )
    arguments = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    with make_client() as client:
        previous = load_previous(client, arguments.previous) if arguments.previous else None
        signals = load_previous(client, signals_beside(arguments.previous), Signals) if arguments.previous else None
        feeds = default_feeds()
        if arguments.sample is not None:
            found = [f for f in feeds if f.found]
            kept = {f.name for f in random.Random(1).sample(found, min(arguments.sample, len(found)))}
            feeds = [f for f in feeds if not f.found or f.name in kept]
        published = previous.model_copy(deep=True) if previous else None  # collecting changes the jobs it is given
        data = collect(previous, feeds, client)
    run = data.runs[0]
    log.info("Run %s: %d jobs, %d new, %d closed", run.status, len(data.jobs), run.new_jobs, run.closed_jobs)
    if run.status == "failed":
        log.error("Every source failed, so the published site stays as it is")
        return 1
    arguments.out.parent.mkdir(parents=True, exist_ok=True)
    signals = remember(signals or Signals(), published, data, {f.name for f in feeds})
    add_closed(data.companies, signals.closed)
    arguments.out.write_text(data.model_dump_json())
    Path(signals_beside(str(arguments.out))).write_text(signals.model_dump_json())
    return 0


if __name__ == "__main__":
    sys.exit(main())
