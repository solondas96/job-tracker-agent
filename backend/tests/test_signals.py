from datetime import UTC, datetime, timedelta

import respx

from app.collector.http import make_client
from app.collector.rates import URL, read_rates
from app.collector.run import signals_beside
from app.collector.signals import remember
from app.site_data import Signals
from tests.test_collect import FakeFeed, raw, run


def test_closed_jobs_and_new_skills_are_remembered():
    now = datetime.now(UTC)
    first = run(None, FakeFeed("himalayas", [raw("1"), raw("2", company="Other")]))
    feeds = {"himalayas"}
    assert remember(Signals(), None, first, feeds) == Signals()

    fresh = raw("3", company="Third", description="Spark and dbt", posted_at=now)
    old = raw("4", company="Fourth", description="Kafka", posted_at=now - timedelta(days=60))
    second = run(first.model_copy(deep=True), FakeFeed("himalayas", [raw("1"), fresh, old], closed=["2"]))
    signals = remember(Signals(), first, second, feeds)
    [closed] = signals.closed
    assert (closed.company, closed.title, closed.countries) == ("Other", "Senior Data Engineer", ["IN"])
    [day] = signals.days
    assert day.sources["himalayas"].model_dump() == {"new": 1, "skills": {"Spark": 1, "dbt": 1}}

    # A second check on the same day adds to the first, and a company no longer followed did not close its jobs.
    third = run(second.model_copy(deep=True), FakeFeed("jobicy", [raw("9", company="Fifth", posted_at=now)]))
    again = remember(signals, second, third, {"jobicy"})
    assert len(again.closed) == 1 and len(again.days) == 1 and set(again.days[0].sources) == {"himalayas", "jobicy"}

    closed.closed_on = "2020-01-01"
    assert remember(signals, third, third, feeds).closed == []


def test_signals_are_kept_beside_the_list():
    assert signals_beside("https://x.io/app/data/jobs.json") == "https://x.io/app/data/signals.json"
    assert signals_beside("/tmp/a/jobs.json") == "/tmp/a/signals.json"


@respx.mock
def test_rates_keep_their_last_good_value():
    rows = [{"quote": "INR", "rate": 93.5}, {"quote": "AED", "rate": 0.0001}, {"quote": "XXX", "rate": 1}]
    route = respx.get(URL).respond(json=rows)
    with make_client() as client:
        rates = read_rates(client, {"AED": 3.6725})
        assert (rates["INR"], rates["AED"], rates["USD"], "XXX" in rates) == (93.5, 3.6725, 1, False)
        route.respond(404)
        assert read_rates(client, {"INR": 90})["INR"] == 90


def test_salaries_in_dollars_follow_the_rates():
    paid = raw(salary_min=9_000_000, salary_currency="INR", salary_period="year")
    data = run(None, FakeFeed("himalayas", [paid]))
    assert data.jobs[0].salary_usd_year == round(9_000_000 / data.rates["INR"])
