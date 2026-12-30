"""The daily run, with made-up feeds in place of real ones."""

import time
from datetime import UTC, datetime, timedelta

import httpx
import pytest
import respx

from app.collector import http
from app.collector.http import FeedError, make_client
from app.collector.run import collect, is_due, load_previous
from app.collector.sources.base import RawPosting
from app.site_data import SiteData


class FakeFeed:
    def __init__(self, name, postings, *, employer=False, complete=True, closed=(), error=None, found=False):
        self.name, self.source = name, name.split(":")[0]
        self.site, self.from_employer, self.complete = name.title(), employer, complete
        self.found = found
        self.postings, self.closed, self.error = postings, set(closed), error

    def fetch(self, client):
        if self.error:
            raise self.error
        return self.postings

    def find_closed(self, client, external_ids):
        self.asked = external_ids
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


def run(previous, *feeds):
    """Every run goes through the file format, as in real life."""
    data = collect(previous, feeds, None)
    return SiteData.model_validate_json(data.model_dump_json())


def titles(data):
    return {j.title for j in data.jobs}


def test_second_run_adds_nothing_and_keeps_ids():
    feed = FakeFeed("jobicy", [raw("1"), raw("2", title="Lead Data Engineer")])
    first = run(None, feed)
    second = run(first, feed)
    assert (first.runs[0].new_jobs, second.runs[0].new_jobs, second.runs[0].closed_jobs) == (2, 0, 0)
    assert second.jobs == first.jobs
    rebuilt = run(None, feed)
    assert {j.id for j in rebuilt.jobs} == {j.id for j in first.jobs}


def test_same_job_on_two_sites_is_merged_and_employer_wins():
    board = FakeFeed("himalayas", [raw("h", company="Acme, Inc.", title="Sr. Data Engineer (Remote)")])
    employer = FakeFeed("greenhouse:acme", [raw("g", description="You know dbt.")], employer=True)
    data = run(run(None, board), employer, board)
    [job] = data.jobs
    assert data.runs[0].new_jobs == 0
    assert (job.title, job.apply_url, job.skills) == ("Senior Data Engineer", "https://x/g", ["dbt"])
    assert {p.source for p in job.postings} == {"himalayas", "greenhouse"}


def test_named_country_beats_vague_employer_text():
    employer = FakeFeed("greenhouse:acme", [raw("g", locations=["Remote"])], employer=True)
    board = FakeFeed("himalayas", [raw("h", locations=["India"])])
    data = None
    for _ in range(2):
        data = run(data, employer, board)
        [job] = data.jobs
        assert (job.scope, job.allowed_countries) == ("restricted", ["IN"])


def test_same_title_for_different_countries_stays_separate():
    feed = FakeFeed("greenhouse:acme", [raw("1"), raw("2", locations=["Remote, US"])], employer=True)
    data = run(run(None, feed), feed, FakeFeed("jobicy", [raw("3", locations=["US"])]))
    assert len(data.jobs) == 2


def test_unwanted_jobs_are_not_saved():
    feed = FakeFeed(
        "jobicy",
        [
            raw("1", title="Data Analyst"),
            raw("2"),
        ],
    )
    data = run(None, feed)
    assert len(data.jobs) == 1 and (data.feeds[0].fetched, data.feeds[0].matched) == (2, 1)


def test_office_jobs_are_kept_and_labelled():
    feed = FakeFeed(
        "lever:acme",
        [
            raw("1", title="Data Engineer", workplace="onsite", locations=["Dubai"]),
            raw("2", description="This is a full-time role. You work 3 days a week in the office.", locations=["Pune"]),
            raw("3", title="Junior Data Engineer", workplace="unstated", locations=["Berlin"]),
            raw("4", title="Data Architect", workplace="hybrid", locations=["HQ"]),
        ],
        employer=True,
    )
    jobs = {j.postings[0].external_id: j for j in run(None, feed).jobs}
    assert [(jobs[i].workplace, jobs[i].scope, jobs[i].allowed_countries) for i in "1234"] == [
        ("onsite", "restricted", ["AE"]),
        ("hybrid", "restricted", ["IN"]),
        ("unstated", "restricted", ["DE"]),
        ("hybrid", "unclear", []),
    ]
    assert (jobs["2"].employment, jobs["3"].employment, jobs["3"].level) == ("full_time", "unstated", "junior")


def test_a_board_fills_in_what_the_employer_left_out():
    employer = FakeFeed("greenhouse:acme", [raw("g", workplace="unstated")], employer=True)
    board = FakeFeed("himalayas", [raw("h", employment="full_time")])
    data = run(run(None, employer, board), employer, board)
    [job] = data.jobs
    assert (job.workplace, job.employment) == ("remote", "full_time")


def test_a_list_saved_before_the_labels_existed_still_loads():
    data = run(None, FakeFeed("jobicy", [raw()])).model_dump(mode="json")
    for name in ("workplace", "employment"):
        del data["jobs"][0][name]
    assert SiteData.model_validate(data).jobs[0].workplace == "remote"


def test_closed_job_leaves_the_list():
    both, one = [raw("1"), raw("2", title="Data Architect")], [raw("1")]
    data = run(run(None, FakeFeed("jobicy", both)), FakeFeed("jobicy", one))
    assert data.runs[0].closed_jobs == 1 and titles(data) == {"Senior Data Engineer"}


def test_job_stays_while_one_site_lists_it():
    board = FakeFeed("himalayas", [raw("h")], complete=False)
    data = run(None, FakeFeed("greenhouse:acme", [raw("g")]), board)
    for _ in range(3):  # the empty board is suspicious at first, then believed
        data = run(data, FakeFeed("greenhouse:acme", []), board)
    assert [p.source for p in data.jobs[0].postings] == ["himalayas"]


def test_partial_feed_closes_only_confirmed_or_unwanted_jobs():
    old = [raw("1"), raw("2", title="Data Architect"), raw("3", title="Staff Data Engineer")]
    data = run(None, FakeFeed("himalayas", old, complete=False))
    now_other_work = raw("3", title="Staff Data Analyst")
    feed = FakeFeed("himalayas", [raw("4", title="Lead Data Engineer"), now_other_work], complete=False, closed=["2"])
    data = run(data, feed)
    assert set(feed.asked) == {"1", "2"}
    assert titles(data) == {"Senior Data Engineer", "Lead Data Engineer"}


def test_failed_feed_does_not_stop_others_or_close_jobs():
    data = run(None, FakeFeed("jobicy", [raw("1")]))
    data = run(
        data,
        FakeFeed("jobicy", [], error=FeedError("HTTP 500 after 3 attempts")),
        FakeFeed("lever:x", [], error=KeyError("title")),
        FakeFeed("himalayas", [raw("2", title="Data Architect")], complete=False),
    )
    assert (data.runs[0].status, data.runs[0].new_jobs, data.runs[0].closed_jobs) == ("partial", 1, 0)
    feeds = {f.feed: f for f in data.feeds}
    assert feeds["jobicy"].error == "HTTP 500 after 3 attempts" and feeds["jobicy"].last_success_at
    assert "KeyError" in feeds["lever:x"].error and feeds["lever:x"].last_success_at is None


def test_all_feeds_failing_fails_the_run():
    assert run(None, FakeFeed("jobicy", [], error=FeedError("down"))).runs[0].status == "failed"


def test_one_bad_posting_saves_nothing_from_that_feed():
    bad = raw("2", title="Data Architect")
    bad.url = None
    data = run(None, FakeFeed("jobicy", [raw("1"), bad]))
    assert (data.feeds[0].status, data.jobs) == ("failed", [])


def test_sudden_drop_is_flagged_then_believed():
    full = [raw(str(i), title=f"Senior Data Engineer {i}") for i in range(20)]
    data = None
    for _ in range(3):
        data = run(data, FakeFeed("jobicy", full))
    for expected in ("suspicious", "suspicious", "ok"):
        data = run(data, FakeFeed("jobicy", full[:3]))
        assert data.feeds[0].status == expected
        assert data.runs[0].closed_jobs == (17 if expected == "ok" else 0)


def test_removed_company_and_older_title_rules_are_cleaned_up():
    data = run(None, FakeFeed("lever:gone", [raw("1")]), FakeFeed("jobicy", [raw("2", company="Globex")]))
    kept = run(data, FakeFeed("jobicy", [raw("2", company="Globex")]))
    assert [j.company for j in kept.jobs] == ["Globex"]
    for job in data.jobs:
        job.title = "Data Entry Specialist"
    assert run(data, FakeFeed("jobicy", [], error=FeedError("down"))).jobs == []


def test_only_a_missing_file_counts_as_a_first_run(monkeypatch, tmp_path):
    monkeypatch.setattr(http.time, "sleep", lambda _: None)
    data = run(None, FakeFeed("jobicy", [raw()]))
    place = "https://site.example/data/jobs.json"
    with respx.mock() as web, make_client() as client:
        web.get(place).respond(200, text=data.model_dump_json())
        assert load_previous(client, place) == data
        web.get(place).respond(404)
        assert load_previous(client, place) is None
        web.get(place).respond(500)
        with pytest.raises(FeedError):
            load_previous(client, place)
        web.get(place).respond(403)
        with pytest.raises(httpx.HTTPStatusError):
            load_previous(client, place)
        web.get(place).respond(200, text="<html>")
        with pytest.raises(ValueError):
            load_previous(client, place)


@pytest.mark.parametrize(
    ("pay", "expected"),
    [
        (dict(salary_max=100_000, salary_currency="USD", salary_period="annual"), 100_000),
        (dict(salary_max=50, salary_currency="USD", salary_period="hourly"), 96_000),
        (dict(salary_max=100_000, salary_currency="XYZ"), None),
    ],
)
def test_salary_in_dollars(pay, expected):
    assert run(None, FakeFeed("jobicy", [raw(**pay)])).jobs[0].salary_usd_year == expected


def boards(count, **kwargs):
    return [FakeFeed(f"workable:b{i}", [], employer=True, found=True, **kwargs) for i in range(count)]


def test_found_boards_take_turns_and_are_read_daily_while_they_have_jobs():
    quiet = boards(70)
    busy = FakeFeed("workable:busy", [raw()], employer=True, found=True)
    first = run(None, busy, *quiet)
    [group] = first.boards
    assert (group.total, group.checked, group.with_jobs, len(first.feeds)) == (71, 71, 1, 1)
    second = run(first, busy, *quiet)
    assert 1 < second.boards[0].checked < 30 and second.runs[0].closed_jobs == 0
    start = datetime(2027, 1, 1, tzinfo=UTC)
    weekly = [FakeFeed(f"ashby:b{i}", [], employer=True, found=True) for i in range(70)]
    for days, feeds in ((14, quiet), (7, weekly)):
        assert all(sum(is_due(f, set(), start + timedelta(days=d)) for d in range(days)) == 1 for f in feeds)


def test_a_found_board_that_closed_loses_its_jobs_after_three_checks():
    data = run(None, FakeFeed("workable:x", [raw()], found=True), FakeFeed("jobicy", []))
    gone = FakeFeed("workable:x", [], found=True, error=FeedError("HTTP 404", 404))
    counts = []
    for _ in range(3):
        data = run(data, gone, FakeFeed("jobicy", []))
        counts.append((len(data.jobs), data.runs[0].status))
    assert counts == [(1, "ok"), (1, "ok"), (0, "ok")]


def test_a_few_broken_found_boards_are_no_alarm_but_many_are():
    broken = boards(3, error=FeedError("HTTP 500", 500))
    named = FakeFeed("jobicy", [raw()])
    data = run(None, named, *broken, *boards(90))
    assert (data.runs[0].status, data.boards[0].failed) == ("ok", 3)
    assert run(None, named, *broken, *boards(5)).runs[0].status == "partial"


def test_thousands_of_jobs_are_matched_quickly():
    many = [raw(str(i), company=f"Company {i}") for i in range(4000)]
    first = run(None, FakeFeed("himalayas", many))
    began = time.monotonic()
    assert run(first, FakeFeed("himalayas", many)).runs[0].new_jobs == 0
    assert time.monotonic() - began < 15


def test_history_has_one_entry_a_day_and_starts_without_a_jump():
    first = run(None, FakeFeed("himalayas", [raw("1")]))
    [day] = first.history
    assert (day.open, day.new, day.closed) == (1, 0, 0)
    second = run(first, FakeFeed("himalayas", [raw("1"), raw("2", company="Other")]))
    [day] = second.history
    assert (day.open, day.new) == (2, 1)
    second.history[0].date = "2026-01-01"
    third = run(second, FakeFeed("himalayas", [raw("1"), raw("2", company="Other"), raw("3", company="Third")]))
    assert [(d.open, d.new) for d in third.history] == [(2, 1), (3, 1)]


def test_boards_not_reached_in_time_keep_their_jobs(monkeypatch):
    feeds = FakeFeed("jobicy", [raw("9", company="Other")]), FakeFeed("workable:x", [raw()], employer=True, found=True)
    first = run(None, *feeds)
    monkeypatch.setattr("app.collector.run.READ_FOR", -1)
    second = run(first, *feeds)
    assert len(second.jobs) == 2 and second.runs[0].closed_jobs == 0 and second.runs[0].status == "ok"
    assert (second.boards[0].checked, second.boards[0].with_jobs) == (0, 1)


def test_a_site_that_wants_no_more_requests_is_left_for_another_day():
    first = run(None, FakeFeed("jobicy", []), FakeFeed("workable:x", [raw()], employer=True, found=True))
    refused = FakeFeed("workable:x", [], found=True, error=FeedError("HTTP 429", 429))
    second = run(first, FakeFeed("jobicy", []), refused, *boards(3))
    assert (len(second.jobs), second.runs[0].status, second.boards[0].failed) == (1, "ok", 0)


def test_boards_not_reached_are_read_by_the_next_run(monkeypatch):
    feeds = [FakeFeed("jobicy", []), *boards(30)]
    monkeypatch.setattr("app.collector.run.READ_FOR", -1)
    first = run(None, *feeds)
    assert (len(first.waiting), first.boards[0].checked) == (30, 0)
    monkeypatch.undo()
    second = run(first, *feeds)
    assert (second.waiting, second.boards[0].checked) == ([], 30)
    assert run(second, *feeds).boards[0].checked < 15


def test_a_refusal_pauses_every_address_of_that_site(monkeypatch):
    waits = []
    monkeypatch.setattr(http, "_turns", {})
    monkeypatch.setattr(http.time, "sleep", waits.append)
    with respx.mock(assert_all_called=False) as web:
        web.get("https://a.recruitee.com/").respond(429, headers={"Retry-After": "0"})
        web.get("https://b.recruitee.com/").respond(200)
        with pytest.raises(FeedError):
            http.request(make_client(), "https://a.recruitee.com/", attempts=2)
        assert 10 in waits
        waits.clear()
        http.request(make_client(), "https://b.recruitee.com/")
        assert waits and waits[0] > 9


def test_a_job_listed_several_times_by_one_company_is_shown_once():
    now = datetime.now(UTC)
    feed = FakeFeed(
        "greenhouse:acme",
        [
            raw("3", posted_at=now),
            raw("1", posted_at=now - timedelta(days=9)),
            raw("2", posted_at=now - timedelta(days=2), locations=["Germany"]),
        ],
    )
    data = run(run(None, feed), feed)
    assert {j.postings[0].external_id for j in data.jobs} == {"1", "2"}
    assert (data.runs[0].new_jobs, data.runs[0].closed_jobs) == (0, 0)


def test_jobs_a_forgotten_board_still_shows_after_a_year_are_left_out():
    old = [raw("1", posted_at=datetime.now(UTC) - timedelta(days=400))]
    assert run(None, FakeFeed("recruitee:acme", old, found=True)).jobs == []
    assert len(run(None, FakeFeed("greenhouse:acme", old)).jobs) == 1
