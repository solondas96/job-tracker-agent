"""Each reader against the documented response shape of its feed. No network is used."""

import httpx
import pytest
import respx

from app.collector import http
from app.collector.discover import boards_in
from app.collector.http import FeedError, make_client
from app.collector.sources.arbeitnow import Arbeitnow
from app.collector.sources.base import remote_segments
from app.collector.sources.companies import (
    Ashby,
    Greenhouse,
    Lever,
    Recruitee,
    SmartRecruiters,
    Workable,
    load_boards,
    load_companies,
)
from app.collector.sources.himalayas import Himalayas
from app.collector.sources.jobicy import Jobicy
from app.collector.sources.platsbanken import Platsbanken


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
            "metadata": [{"name": "Employment Type", "value": "Contractor" if id == 1 else None}],
            "first_published": "2026-12-01T00:00:00-05:00",
        }

    web.get(url__startswith="https://boards-api.greenhouse.io/v1/boards/acme/jobs").respond(
        200, json={"jobs": [job(1, "London; Remote"), job(2, "Berlin"), job(3, "Remote", ["Remote - India"])]}
    )
    jobs = Greenhouse("acme", "Acme").fetch(make_client())
    assert [j.workplace for j in jobs] == ["remote", "unstated", "remote"]
    assert [j.employment for j in jobs] == ["contract", "unstated", "unstated"]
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
                "categories": {"location": "India", "allLocations": ["India", "Remote"], "commitment": "Regular"},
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
    assert [j.workplace for j in jobs] == ["remote", "hybrid"]
    assert [j.employment for j in jobs] == ["full_time", "unstated"]
    assert jobs[0].description == "Hi\nNeed\nSQL" and jobs[0].salary_period == "year"


def test_ashby(web):
    base = {
        "title": "Data Engineer",
        "employmentType": "FullTime",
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
    assert [j.workplace for j in jobs] == ["remote", "hybrid", "remote"]
    assert jobs[0].employment == "full_time"
    assert (jobs[0].salary_min, jobs[0].salary_period) == (100000, "year")
    assert jobs[2].locations == ["Remote", "India"]


def test_temporary_errors_are_retried(web):
    route = web.get("https://jobicy.com/api/jobs")
    route.side_effect = [httpx.Response(503), httpx.ConnectError("x"), httpx.Response(200, json={"jobs": []})]
    assert Jobicy().fetch(make_client()) == []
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
    web.get("https://jobicy.com/api/jobs").mock(return_value=response)
    with pytest.raises(FeedError):
        Jobicy().fetch(make_client())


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


def test_smartrecruiters_reads_the_description_of_wanted_jobs_only(web):
    base = "https://api.smartrecruiters.com/v1/companies/Acme1/postings"
    place = {"city": "Pune", "region": "MH", "country": "in", "remote": False, "hybrid": True}
    listed = {
        "id": "1",
        "name": "Senior Data Engineer",
        "company": {"name": "Acme"},
        "location": place,
        "typeOfEmployment": {"label": "Full-time"},
        "releasedDate": "2026-12-01T08:00:00.000Z",
    }
    web.get(f"{base}/1").respond(
        200, json={**listed, "jobAd": {"sections": {"jobDescription": {"text": "<p>Spark</p>"}, "videos": None}}}
    )
    web.get(base).respond(200, json={"content": [listed, {**listed, "id": "2", "name": "Data Analyst"}]})
    feed = SmartRecruiters("Acme1")
    wanted, other = feed.fetch(make_client())
    assert feed.site == "Acme careers" and wanted.company == "Acme"
    assert (wanted.locations, wanted.workplace, wanted.employment) == (["Pune, MH, India"], "hybrid", "full_time")
    assert wanted.description == "Spark" and other.description == ""


def test_workable(web):
    job = {
        "title": "Data Engineer",
        "shortcode": "ABC",
        "url": "https://apply.workable.com/j/ABC",
        "employment_type": "Contract",
        "telecommuting": True,
        "published_on": "2026-12-01",
        "description": "<p>Hi</p>",
        "locations": [{"city": "Dubai", "region": "Dubai", "country": "United Arab Emirates"}],
    }
    web.get(url__startswith="https://apply.workable.com/api/v1/widget/accounts/acme").respond(
        200, json={"name": "Acme Ltd", "jobs": [job]}
    )
    [found] = Workable("acme").fetch(make_client())
    assert (found.company, found.workplace, found.employment) == ("Acme Ltd", "remote", "contract")
    assert found.locations == ["Dubai, Dubai, United Arab Emirates"] and found.posted_at.year == 2026


def test_recruitee(web):
    job = {
        "id": 7,
        "title": "Data Engineer",
        "careers_url": "https://acme.recruitee.com/o/de",
        "city": "Utrecht",
        "country_code": "NL",
        "hybrid": True,
        "on_site": True,
        "employment_type_code": "fulltime_permanent",
        "description": "<p>Hi</p>",
        "requirements": "<p>SQL</p>",
        "published_at": "2026-12-01 10:00:00 UTC",
        "company_name": "Acme",
    }
    web.get("https://acme.recruitee.com/api/offers/").respond(200, json={"offers": [job]})
    [found] = Recruitee("acme").fetch(make_client())
    assert (found.locations, found.workplace, found.employment) == (["Utrecht, Netherlands"], "hybrid", "full_time")
    assert found.description == "Hi\nSQL" and found.posted_at.hour == 10


def test_arbeitnow_and_platsbanken(web):
    job = {
        "slug": "de-1",
        "url": "https://www.arbeitnow.com/jobs/de-1",
        "title": "Data Engineer",
        "company_name": "Acme",
        "description": "<p>Hi</p>",
        "remote": False,
        "location": "Berlin",
        "job_types": ["Full Time"],
        "created_at": 1785983902,
    }
    web.get("https://www.arbeitnow.com/api/job-board-api").mock(
        side_effect=lambda r: httpx.Response(200, json={"data": [job] if r.url.params["page"] == "1" else []})
    )
    [found] = Arbeitnow().fetch(make_client())
    assert (found.locations, found.workplace, found.employment) == (["Berlin"], "unstated", "full_time")

    hit = {
        "id": "9",
        "headline": "Senior Dataingenjör",
        "webpage_url": "https://arbetsformedlingen.se/platsbanken/annonser/9",
        "description": {"text": "Hej"},
        "employer": {"name": "Acme AB"},
        "workplace_address": {"municipality": "Malmö"},
        "working_hours_type": {"label": "Heltid"},
        "application_details": {"url": None},
        "publication_date": "2026-12-01T00:00:00",
    }
    web.get(url__startswith="https://jobsearch.api.jobtechdev.se/search").respond(200, json={"hits": [hit]})
    [found] = Platsbanken().fetch(make_client())
    assert (found.locations, found.employment, found.apply_url) == (["Malmö, Sweden"], "full_time", hit["webpage_url"])


def test_boards_found_automatically_skip_the_chosen_ones(tmp_path):
    chosen = load_companies()[0]
    (tmp_path / "boards.txt").write_text(f"{chosen.source} {chosen.board}\nworkable acme-data\n")
    [feed] = load_boards(tmp_path / "boards.txt")
    assert (feed.name, feed.company, feed.found, chosen.found) == ("workable:acme-data", "Acme Data", True, False)


def test_board_names_come_from_addresses():
    line = (
        'io,greenhouse,boards)/{0}/jobs 2026 {{"url": "https://boards.greenhouse.io/{0}/jobs/1?x=1", "status": "200"}}'
    )
    lines = [line.format(name) for name in ("Acme", "acme", "embed", "acme-demo", "robots.txt")]
    assert boards_in("greenhouse", [*lines, "io,other)/x"]) == {"acme"}
