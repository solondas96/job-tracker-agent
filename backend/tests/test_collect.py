from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select

from app.collector.http import FeedError
from app.collector.run import collect
from app.collector.sources.base import RawPosting
from app.models import FeedRun, Job, Posting, Run, TrackerEntry


class FakeFeed:
    def __init__(self, name, postings, *, employer=False, complete=True, closed=(), error=None):
        self.name, self.source = name, name.split(":")[0]
        self.site, self.from_employer, self.complete = name.title(), employer, complete
        self.postings, self.closed, self.error = postings, set(closed), error

    def fetch(self, client):
        if self.error:
            raise self.error
        return self.postings

    def find_closed(self, client, external_ids):
        return self.closed & set(external_ids)


def raw(id="1", title="Senior Data Engineer", company="Acme", locations=("India",), **kwargs):
    return RawPosting(
        external_id=id,
        url=f"https://x/{id}",
        title=title,
        company=company,
        description=kwargs.pop("description", "Build pipelines."),
        locations=list(locations),
        **kwargs,
    )


def count(db, model=Job):
    return db.scalar(select(func.count()).select_from(model))


def test_second_run_adds_nothing(db):
    feeds = [FakeFeed("remotive", [raw("1"), raw("2", title="Lead Data Engineer")])]
    assert collect(db, feeds, None).new_jobs == 2
    assert collect(db, feeds, None).new_jobs == 0
    assert (count(db), count(db, Posting)) == (2, 2)


def test_same_job_on_two_sites_is_merged_and_employer_wins(db):
    board = FakeFeed(
        "himalayas",
        [raw("h", company="Acme, Inc.", title="Sr. Data Engineer (Remote)", description="Board copy")],
    )
    collect(db, [board], None)
    employer = FakeFeed("greenhouse:acme", [raw("g", description="Employer copy")], employer=True)
    run = collect(db, [employer, board], None)
    assert run.new_jobs == 0
    job = db.scalars(select(Job)).one()
    assert job.description == "Employer copy" and job.apply_url == "https://x/g"
    assert {p.source for p in job.postings} == {"himalayas", "greenhouse"}


def test_named_country_beats_vague_employer_text(db):
    employer = FakeFeed("greenhouse:acme", [raw("g", locations=["Remote"])], employer=True)
    board = FakeFeed("himalayas", [raw("h", locations=["India"])])
    for _ in range(2):
        collect(db, [employer, board], None)
        job = db.scalars(select(Job)).one()
        assert (job.scope, job.allowed_countries) == ("restricted", ["IN"])


def test_same_title_for_different_countries_stays_separate(db):
    feed = FakeFeed("greenhouse:acme", [raw("1"), raw("2", locations=["Remote, US"])], employer=True)
    collect(db, [feed], None)
    collect(db, [feed, FakeFeed("remotive", [raw("3", locations=["US"])])], None)
    assert count(db) == 2


def test_unwanted_jobs_are_not_saved(db):
    feed = FakeFeed(
        "remotive",
        [
            raw("1", title="Data Analyst"),
            raw("2", remote=False),
            raw("3", description="You will work 3 days a week in the office."),
            raw("4"),
        ],
    )
    collect(db, [feed], None)
    assert count(db) == 1
    record = db.scalars(select(FeedRun)).one()
    assert (record.fetched, record.matched) == (4, 1)


def test_missing_job_closes_keeps_notes_and_can_reopen(db):
    both, one = [raw("1"), raw("2", title="Data Architect")], [raw("1")]
    collect(db, [FakeFeed("remotive", both)], None)
    job = db.scalars(select(Job).where(Job.title == "Data Architect")).one()
    db.add(TrackerEntry(job_id=job.id, status="applied", notes="Spoke to Ana"))
    db.commit()
    assert collect(db, [FakeFeed("remotive", one)], None).closed_jobs == 1
    db.expire_all()
    assert job.closed_at and job.tracker.notes == "Spoke to Ana"
    assert collect(db, [FakeFeed("remotive", both)], None).new_jobs == 0
    db.expire_all()
    assert job.closed_at is None


def test_job_stays_open_while_one_site_lists_it(db):
    collect(db, [FakeFeed("greenhouse:acme", [raw("g")]), FakeFeed("himalayas", [raw("h")], complete=False)], None)
    collect(db, [FakeFeed("greenhouse:acme", []), FakeFeed("himalayas", [raw("h")], complete=False)], None)
    # The empty board is suspicious the first time, so nothing closes. Repeated often enough, it is believed.
    collect(db, [FakeFeed("greenhouse:acme", []), FakeFeed("himalayas", [raw("h")], complete=False)], None)
    collect(db, [FakeFeed("greenhouse:acme", []), FakeFeed("himalayas", [raw("h")], complete=False)], None)
    job = db.scalars(select(Job)).one()
    assert job.closed_at is None
    assert {p.source: p.active for p in job.postings} == {"greenhouse": False, "himalayas": True}


def test_partial_feed_closes_only_confirmed_jobs(db):
    collect(db, [FakeFeed("himalayas", [raw("1"), raw("2", title="Data Architect")], complete=False)], None)
    collect(
        db,
        [FakeFeed("himalayas", [raw("3", title="Lead Data Engineer")], complete=False, closed=["2"])],
        None,
    )
    assert {j.title for j in db.scalars(select(Job).where(Job.closed_at.is_not(None)))} == {"Data Architect"}


def test_failed_feed_does_not_stop_others_or_close_jobs(db):
    collect(db, [FakeFeed("remotive", [raw("1")])], None)
    run = collect(
        db,
        [
            FakeFeed("remotive", [], error=FeedError("HTTP 500 after 3 attempts")),
            FakeFeed("lever:x", [], error=KeyError("title")),
            FakeFeed("jobicy", [raw("2", title="Data Architect")], complete=False),
        ],
        None,
    )
    assert (run.status, run.new_jobs, run.closed_jobs) == ("partial", 1, 0)
    errors = dict(db.execute(select(FeedRun.feed, FeedRun.error).where(FeedRun.status == "failed")).all())
    assert errors["remotive"] == "HTTP 500 after 3 attempts" and "KeyError" in errors["lever:x"]


def test_all_feeds_failing_fails_the_run(db):
    assert collect(db, [FakeFeed("remotive", [], error=FeedError("down"))], None).status == "failed"


def test_one_bad_posting_saves_nothing_from_that_feed(db):
    bad = raw("2")
    bad.title = "Senior Data Engineer"
    bad.url = None
    run = collect(db, [FakeFeed("remotive", [raw("1"), bad])], None)
    assert (run.status, run.new_jobs, count(db)) == ("failed", 0, 0)


def test_sudden_drop_is_flagged_then_believed(db):
    full = [raw(str(i), title=f"Senior Data Engineer {i}") for i in range(20)]
    for _ in range(3):
        collect(db, [FakeFeed("remotive", full)], None)
    for expected in ("suspicious", "suspicious", "ok"):
        run = collect(db, [FakeFeed("remotive", full[:3])], None)
        record = db.scalars(select(FeedRun).where(FeedRun.run_id == run.id)).one()
        assert record.status == expected
        assert run.closed_jobs == (17 if expected == "ok" else 0)


def test_interrupted_run_is_marked_failed(db):
    db.add(Run(started_at=datetime.now(UTC) - timedelta(days=1), status="running", new_jobs=0, closed_jobs=0))
    db.commit()
    collect(db, [FakeFeed("remotive", [raw()])], None)
    assert [r.status for r in db.scalars(select(Run).order_by(Run.id))] == ["failed", "ok"]


@pytest.mark.parametrize(
    ("pay", "expected"),
    [
        (dict(salary_max=100_000, salary_currency="USD", salary_period="annual"), 100_000),
        (dict(salary_max=50, salary_currency="USD", salary_period="hourly"), 96_000),
        (dict(salary_max=100_000, salary_currency="XYZ"), None),
    ],
)
def test_salary_in_dollars(db, pay, expected):
    collect(db, [FakeFeed("remotive", [raw(**pay)])], None)
    assert db.scalars(select(Job)).one().salary_usd_year == expected
