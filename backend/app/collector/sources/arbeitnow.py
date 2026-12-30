"""https://www.arbeitnow.com/api/job-board-api - jobs in Europe, mostly Germany, newest first. No key needed."""

import httpx

from app.collector.http import FeedError, get_json
from app.collector.sources.base import RawPosting, from_timestamp, text_for
from app.matching.workplace import REMOTE, named_employment, workplace_from_place

URL = "https://www.arbeitnow.com/api/job-board-api"
MAX_PAGES = 30


class Arbeitnow:
    source = name = "arbeitnow"
    site = "Arbeitnow"
    from_employer = found = False
    # A job that is no longer among the newest pages is old or filled.
    complete = True

    def fetch(self, client: httpx.Client) -> list[RawPosting]:
        found: dict[str, RawPosting] = {}
        for page in range(1, MAX_PAGES + 1):
            data = get_json(client, URL, params={"page": page}, attempts=5)
            if not isinstance(data, dict) or not isinstance(data.get("data"), list):
                raise FeedError("The response format changed: no data list")
            if not data["data"]:
                break
            found |= {job["slug"]: self.parse(job) for job in data["data"]}
        return list(found.values())

    def parse(self, job: dict) -> RawPosting:
        location = job.get("location") or ""
        return RawPosting(
            external_id=job["slug"],
            url=job["url"],
            apply_url=job["url"],
            title=job["title"],
            company=job["company_name"],
            description=text_for(job["title"], job.get("description")),
            locations=[location],
            workplace=REMOTE if job.get("remote") else workplace_from_place(f"{location} {job['title']}"),
            employment=named_employment(" ".join(job.get("job_types") or [])),
            posted_at=from_timestamp(job.get("created_at")),
        )

    def find_closed(self, client: httpx.Client, external_ids: list[str]) -> set[str]:
        return set()
