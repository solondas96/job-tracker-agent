"""https://himalayas.app/api - free, no key needed. Requires a visible link back to Himalayas."""

import random
import time
from urllib.parse import urlsplit

import httpx

from app.collector.http import FeedError, get_json, request
from app.collector.sources.base import RawPosting, from_timestamp, text_for, to_int
from app.matching.workplace import named_employment

BASE = "https://himalayas.app"
QUERIES = [
    "data engineer",
    "data architect",
    "data platform engineer",
    "data platform",
    "ai data engineer",
    "analytics engineer",
]
MAX_PAGES = 15
MAX_PAGES_EVERYWHERE = 50
# Each check is one request, so a long list is checked over several days.
MAX_CLOSED_CHECKS = 300


class Himalayas:
    source = name = "himalayas"
    site = "Himalayas"
    from_employer = found = False
    complete = False

    def __init__(self, countries: list[str], api_key: str = "", pause: float = 1.1):
        self.countries = countries
        self.pause = pause
        self.headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}

    def fetch(self, client: httpx.Client) -> list[RawPosting]:
        found: dict[str, RawPosting] = {}
        # A country search also returns worldwide jobs, but they can fall outside its first pages.
        for where in [*({"country": c} for c in self.countries), {"worldwide": "true"}, {}]:
            for query in QUERIES:
                for page in range(1, (MAX_PAGES if where else MAX_PAGES_EVERYWHERE) + 1):
                    params = {"q": query, **where, "sort": "recent", "page": page}
                    data = get_json(client, f"{BASE}/jobs/api/search", params=params, headers=self.headers)
                    if not isinstance(data, dict) or not isinstance(data.get("jobs"), list):
                        raise FeedError("The response format changed: no jobs list")
                    if not data["jobs"]:
                        break
                    before = len(found)
                    for job in data["jobs"]:
                        posting = self.parse(job)
                        found.setdefault(posting.external_id, posting)
                    time.sleep(self.pause)
                    if where and len(found) == before and page > 2:
                        break
        return list(found.values())

    def parse(self, job: dict) -> RawPosting:
        limits = job.get("locationRestrictions") or []
        locations = [x.get("name", "") if isinstance(x, dict) else str(x) for x in limits]
        return RawPosting(
            external_id=job["guid"],
            url=job["guid"],
            apply_url=job.get("applicationLink") or job["guid"],
            title=job["title"],
            company=job["companyName"],
            description=text_for(job["title"], job.get("description") or job.get("excerpt")),
            locations=locations,
            worldwide_claim=not locations,
            employment=named_employment(job.get("employmentType")),
            posted_at=from_timestamp(job.get("pubDate")),
            salary_min=to_int(job.get("minSalary")),
            salary_max=to_int(job.get("maxSalary")),
            salary_currency=job.get("currency"),
            salary_period=job.get("salaryPeriod") or "annual",
        )

    def find_closed(self, client: httpx.Client, external_ids: list[str]) -> set[str]:
        closed = set()
        if len(external_ids) > MAX_CLOSED_CHECKS:
            external_ids = random.sample(external_ids, MAX_CLOSED_CHECKS)
        for guid in external_ids:
            url = f"{BASE}/jobs/api{urlsplit(guid).path}"
            if request(client, url, headers=self.headers).status_code in (404, 410):
                closed.add(guid)
            time.sleep(self.pause)
        return closed
