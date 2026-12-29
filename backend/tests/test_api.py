from datetime import UTC, datetime, timedelta

import pytest
from test_collect import FakeFeed, raw

from app.collector.run import collect
from app.config import Settings
from app.models import Job


@pytest.fixture
def jobs(db):
    collect(
        db,
        [
            FakeFeed(
                "remotive",
                [
                    raw(
                        "india",
                        title="Senior Data Engineer",
                        locations=["India"],
                        salary_max=60_000,
                        salary_currency="USD",
                    ),
                    raw("world", title="Lead Data Engineer", company="Globex", locations=["Worldwide"]),
                    raw("us", title="Data Architect", locations=["USA"]),
                    raw("vague", title="Staff Data Engineer", locations=["Remote"]),
                    raw(
                        "notin",
                        title="Principal Data Engineer",
                        locations=["Worldwide"],
                        description="We are unable to hire in India.",
                    ),
                    raw("emea", title="Data Platform Engineer", locations=["EMEA"]),
                ],
            )
        ],
        None,
    )


def titles(response):
    assert response.status_code == 200, response.text
    return {j["title"] for j in response.json()["items"]}


def test_everything_needs_sign_in(anonymous):
    for path in ("jobs", "jobs/1", "tracker", "summary", "health/sources", "preferences", "countries"):
        assert anonymous.get(f"/api/{path}").status_code == 401, path
    assert anonymous.put("/api/jobs/1/tracker", json={"status": "saved"}).status_code == 401
    assert anonymous.get("/api/health").json() == {"status": "ok"}
    assert anonymous.get("/api/auth/session").json() == {"signed_in": False}


def test_sign_in_and_out(anonymous):
    assert anonymous.post("/api/auth/login", json={"password": "wrong"}).status_code == 401
    response = anonymous.post("/api/auth/login", json={"password": "correct horse"})
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie
    assert anonymous.get("/api/summary").status_code == 200
    anonymous.post("/api/auth/logout")
    assert anonymous.get("/api/summary").status_code == 401


def test_forged_cookie_is_refused(anonymous):
    anonymous.cookies.set("session", "owner.abc.def")
    assert anonymous.get("/api/summary").status_code == 401


def test_guessing_is_limited(anonymous):
    for _ in range(10):
        anonymous.post("/api/auth/login", json={"password": "wrong"})
    assert anonymous.post("/api/auth/login", json={"password": "correct horse"}).status_code == 429


def test_unset_password_never_signs_in(anonymous):
    from app.config import get_settings
    from app.main import app

    app.dependency_overrides[get_settings] = lambda: Settings(app_password="", session_secret="")
    try:
        assert anonymous.post("/api/auth/login", json={"password": ""}).status_code == 503
        assert anonymous.get("/api/summary").status_code == 401
    finally:
        app.dependency_overrides.clear()


def test_changes_need_the_app_header(client):
    assert client.put("/api/preferences", json={}, headers={"X-App": ""}).status_code == 403


def test_default_list_shows_jobs_open_from_india(client, jobs):
    assert titles(client.get("/api/jobs")) == {"Senior Data Engineer", "Lead Data Engineer"}
    assert titles(client.get("/api/jobs", params={"label": "unclear"})) == {"Staff Data Engineer"}
    assert titles(client.get("/api/jobs", params={"label": "not_open"})) == {
        "Data Architect",
        "Principal Data Engineer",
        "Data Platform Engineer",
    }


def test_uae_mark_and_moving_country(client, jobs):
    items = {j["title"]: j for j in client.get("/api/jobs").json()["items"]}
    assert items["Lead Data Engineer"]["open_in_future_country"]
    assert not items["Senior Data Engineer"]["open_in_future_country"]
    assert titles(client.get("/api/jobs", params={"open_in_future_country": True})) == {"Lead Data Engineer"}

    move = {"home_country": "AE", "future_country": None, "timezone": "Asia/Dubai"}
    assert client.put("/api/preferences", json=move).status_code == 200
    assert client.get("/api/preferences").json() == move
    assert titles(client.get("/api/jobs")) == {
        "Lead Data Engineer",
        "Data Platform Engineer",
        "Principal Data Engineer",
    }


def test_filters(client, jobs):
    get = lambda **params: titles(client.get("/api/jobs", params=params))  # noqa: E731
    assert get(q="globex lead") == {"Lead Data Engineer"}
    assert get(q="100%") == set()
    assert get(level="senior") == {"Senior Data Engineer"}
    assert get(role="data_architect") == set()
    assert get(source="himalayas") == set()
    assert get(has_salary=True) == get(min_salary_usd=50_000) == {"Senior Data Engineer"}
    assert get(min_salary_usd=70_000) == set()
    page = client.get("/api/jobs", params={"page_size": 1, "page": 2}).json()
    assert page["total"] == 2 and len(page["items"]) == 1


def test_new_today(client, db, jobs):
    job = db.query(Job).filter_by(title="Lead Data Engineer").one()
    job.first_seen_at = datetime.now(UTC) - timedelta(days=2)
    db.commit()
    assert titles(client.get("/api/jobs", params={"new_only": True})) == {"Senior Data Engineer"}
    summary = client.get("/api/summary").json()
    assert (summary["new_open"], summary["new_unclear"]) == (1, 1)
    assert summary["last_run"]["status"] == "ok"


def test_empty_database(client):
    assert client.get("/api/jobs", params={"new_only": True}).json()["items"] == []
    assert client.get("/api/summary").json()["last_run"] is None
    assert client.get("/api/health/sources").json() == {"runs": [], "feeds": []}
    assert client.get("/api/jobs/99").status_code == 404


def test_tracker(client, jobs):
    job_id = client.get("/api/jobs", params={"q": "globex"}).json()["items"][0]["id"]
    body = {"status": "saved", "notes": "", "applied_on": None, "follow_up_on": None}
    assert client.put(f"/api/jobs/{job_id}/tracker", json=body).json()["tracker"]["status"] == "saved"
    body |= {"status": "applied", "notes": "Sent CV", "applied_on": "2026-12-30"}
    client.put(f"/api/jobs/{job_id}/tracker", json=body)
    [tracked] = client.get("/api/tracker").json()
    assert tracked["tracker"]["notes"] == "Sent CV" and tracked["tracker"]["applied_on"] == "2026-12-30"
    assert client.put(f"/api/jobs/{job_id}/tracker", json={"status": "hired"}).status_code == 422
    assert client.delete(f"/api/jobs/{job_id}/tracker").status_code == 204
    assert client.get("/api/tracker").json() == []


def test_job_detail(client, jobs):
    job_id = client.get("/api/jobs", params={"q": "acme"}).json()["items"][0]["id"]
    detail = client.get(f"/api/jobs/{job_id}").json()
    assert detail["allowed_countries"] == ["India"] and detail["evidence"] == "Location on Remotive: India"


def test_source_health(client, db, jobs):
    from app.collector.http import FeedError

    collect(db, [FakeFeed("remotive", [], error=FeedError("HTTP 500 after 3 attempts"))], None)
    [feed] = client.get("/api/health/sources").json()["feeds"]
    assert feed["status"] == "failed" and feed["last_success_at"]


def test_preferences_are_checked(client):
    bad = {"home_country": "ZZ", "future_country": None, "timezone": "Asia/Dubai"}
    assert client.put("/api/preferences", json=bad).status_code == 422
    assert client.put("/api/preferences", json=bad | {"home_country": "IN", "timezone": "Mars"}).status_code == 422
