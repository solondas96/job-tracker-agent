"""Each reader against the documented response shape of its feed. No network is used."""

import httpx
import pytest
import respx

from app.collector import http
from app.collector.http import FeedError, make_client
from app.collector.sources.base import remote_segments
from app.collector.sources.companies import Ashby, Greenhouse, Lever, load_companies
from app.collector.sources.himalayas import Himalayas
from app.collector.sources.jobicy import Jobicy
from app.collector.sources.remotive import Remotive


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch):
    monkeypatch.setattr(http.time, "sleep", lambda _: None)


@pytest.fixture
def web():
    with respx.mock as router:
        yield router


HIMALAYAS_JOB = {
    "title": "Senior Data Engineer",
    "excerpt": "x",
    "companyName": "Acme",
    "companySlug": "acme",
    "minSalary": 100000,
    "maxSalary": 120000,
    "salaryPeriod": "annual",
    "currency": "USD",
    "locationRestrictions": [],
    "description": "<p>Build &amp; run pipelines</p><ul><li>Spark</li></ul>",
    "pubDate": 1785983902,
    "expiryDate": 1791167901,
    "applicationLink": "https://himalayas.app/companies/acme/jobs/sde?utm_source=api",
    "guid": "https://himalayas.app/companies/acme/jobs/sde",
}


def test_himalayas(web):
    india = {**HIMALAYAS_JOB, "guid": HIMALAYAS_JOB["guid"] + "-2", "locationRestrictions": ["India"]}
    as_object = {
        **india,
        "guid": india["guid"] + "3",
        "locationRestrictions": [{"alpha2": "IN", "name": "India"}],
    }

    def reply(request):
        first = request.url.params["page"] == "1"
        return httpx.Response(200, json={"jobs": [HIMALAYAS_JOB, india, as_object] if first else []})

    web.get(url__startswith="https://himalayas.app/jobs/api/search").mock(side_effect=reply)
    jobs = Himalayas(["IN"], pause=0).fetch(make_client())
    assert len(jobs) == 3
    assert jobs[0].worldwide_claim and jobs[0].description == "Build & run pipelines\nSpark"
    assert jobs[0].apply_url.endswith("utm_source=api")
    assert jobs[1].locations == jobs[2].locations == ["India"] and not jobs[1].worldwide_claim


def test_himalayas_closed_check(web):
    base = "https://himalayas.app/jobs/api/companies/acme/jobs/"
    web.get(base + "open").respond(200, json={"job": {}})
    web.get(base + "closed").respond(410, json={"expiryDate": 1})
    guids = [f"https://himalayas.app/companies/acme/jobs/{x}" for x in ("open", "closed")]
    assert Himalayas(["IN"], pause=0).find_closed(make_client(), guids) == {guids[1]}


def test_remotive(web):
    web.get("https://remotive.com/api/remote-jobs").respond(
        200,
        json={
            "job-count": 1,
            "jobs": [
                {
                    "id": 7,
                    "url": "https://remotive.com/remote/jobs/data/x-7",
                    "title": "Data Engineer",
                    "company_name": "Acme",
                    "publication_date": "2026-12-20T10:00:00",
                    "candidate_required_location": "Worldwide",
                    "salary": "$100k",
                    "description": "<p>Hi</p>",
                }
            ],
        },
    )
    [job] = Remotive().fetch(make_client())
    assert (job.external_id, job.locations, job.salary_text) == ("7", ["Worldwide"], "$100k")
    assert job.posted_at.tzinfo is not None


def test_jobicy_follows_pages_and_checks_status(web):
    def reply(request):
        page_two = "cursor" in request.url.params
        job = {
            "id": 2 if page_two else 1,
            "url": "https://jobicy.com/jobs/1",
            "jobTitle": "Data &amp; AI Engineer",
            "companyName": "Acme",
            "jobGeo": "Anywhere",
            "jobDescription": "<p>Hi</p>",
            "pubDate": "2026-12-20T10:00:00+00:00",
        }
        return httpx.Response(200, json={"jobs": [job], "hasMore": not page_two, "nextCursor": "abc"})

    web.get("https://jobicy.com/api/jobs/status").respond(
        200, json={"jobs": [{"id": 1, "status": "closed"}, {"id": 2, "status": "unknown"}]}
    )
    web.get("https://jobicy.com/api/jobs").mock(side_effect=reply)
    jobs = Jobicy().fetch(make_client())
    assert [j.external_id for j in jobs] == ["1", "2"]
    assert jobs[0].title == "Data & AI Engineer"
    assert Jobicy().find_closed(make_client(), ["1", "2"]) == {"1"}


def test_greenhouse(web):
    def job(id, location, offices=()):
        return {
            "id": id,
            "absolute_url": f"https://x/{id}",
            "title": "Data Engineer",
            "content": "&lt;p&gt;Hi&lt;/p&gt;",
            "location": {"name": location},
            "offices": [{"name": o} for o in offices],
            "first_published": "2026-12-01T00:00:00-05:00",
        }

    web.get(url__startswith="https://boards-api.greenhouse.io/v1/boards/acme/jobs").respond(
        200, json={"jobs": [job(1, "London; Remote"), job(2, "Berlin"), job(3, "Remote", ["Remote - India"])]}
    )
    jobs = Greenhouse("acme", "Acme").fetch(make_client())
    assert [j.remote for j in jobs] == [True, False, True]
    assert jobs[0].locations == ["Remote"]
    assert jobs[2].locations == ["Remote", "Remote - India"]
    assert jobs[0].description == "Hi"


def test_lever(web):
    web.get(url__startswith="https://api.lever.co/v0/postings/acme").respond(
        200,
        json=[
            {
                "id": "a",
                "text": "Data Engineer",
                "hostedUrl": "https://x/a",
                "applyUrl": "https://x/a/apply",
                "categories": {"location": "India", "allLocations": ["India", "Remote"]},
                "workplaceType": "remote",
                "createdAt": 1785983902000,
                "descriptionPlain": "Hi",
                "lists": [{"text": "Need", "content": "<li>SQL</li>"}],
                "additionalPlain": "",
                "salaryRange": {"min": 1, "max": 2, "currency": "USD", "interval": "per-year-salary"},
            },
            {
                "id": "b",
                "text": "Data Engineer",
                "hostedUrl": "https://x/b",
                "workplaceType": "hybrid",
                "categories": {"location": "Remote"},
                "createdAt": 1,
            },
        ],
    )
    jobs = Lever("acme", "Acme").fetch(make_client())
    assert [j.remote for j in jobs] == [True, False]
    assert jobs[0].description == "Hi\nNeed\nSQL" and jobs[0].salary_period == "year"


def test_ashby(web):
    base = {
        "title": "Data Engineer",
        "jobUrl": "https://x/1",
        "applyUrl": "https://x/1/apply",
        "isListed": True,
        "publishedAt": "2026-12-01T00:00:00.000+00:00",
        "descriptionHtml": "<p>Hi</p>",
        "address": None,
    }
    web.get(url__startswith="https://api.ashbyhq.com/posting-api/job-board/acme").respond(
        200,
        json={
            "jobs": [
                {
                    **base,
                    "id": "1",
                    "location": "Remote, APAC",
                    "workplaceType": "Remote",
                    "isRemote": True,
                    "compensation": {
                        "summaryComponents": [
                            {
                                "compensationType": "Salary",
                                "interval": "1 YEAR",
                                "currencyCode": "USD",
                                "minValue": 1e5,
                                "maxValue": 2e5,
                            }
                        ]
                    },
                },
                {
                    **base,
                    "id": "2",
                    "location": "Paris",
                    "workplaceType": "Hybrid",
                    "isRemote": True,
                    "compensation": None,
                },
                {
                    **base,
                    "id": "3",
                    "location": "Remote",
                    "workplaceType": None,
                    "isRemote": None,
                    "secondaryLocations": [{"location": "India"}],
                },
                {**base, "id": "4", "isListed": False},
            ]
        },
    )
    jobs = Ashby("acme", "Acme").fetch(make_client())
    assert [j.remote for j in jobs] == [True, False, True]
    assert (jobs[0].salary_min, jobs[0].salary_period) == (100000, "year")
    assert jobs[2].locations == ["Remote", "India"]


def test_temporary_errors_are_retried(web):
    route = web.get("https://remotive.com/api/remote-jobs")
    route.side_effect = [httpx.Response(503), httpx.ConnectError("x"), httpx.Response(200, json={"jobs": []})]
    assert Remotive().fetch(make_client()) == []
    assert route.call_count == 3


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(500),
        httpx.Response(404),
        httpx.Response(200, text="<html>"),
        httpx.Response(200, json={"x": 1}),
    ],
)
def test_broken_feeds_raise(web, response):
    web.get("https://remotive.com/api/remote-jobs").mock(return_value=response)
    with pytest.raises(FeedError):
        Remotive().fetch(make_client())


def test_company_list_loads():
    feeds = load_companies()
    assert len(feeds) == len({f.name for f in feeds}) > 0


@pytest.mark.parametrize(
    ("location", "kept"),
    [
        ("London; Remote", ["Remote"]),
        ("Remote; United Kingdom", ["Remote", "United Kingdom"]),
        ("Remote US; Remote India", ["Remote US", "Remote India"]),
        ("United States; San Francisco", ["United States", "San Francisco"]),
        ("Remote; Paris; Remote; Barcelona", ["Remote"]),
    ],
)
def test_office_cities_beside_remote_are_dropped(location, kept):
    assert remote_segments(location) == kept
