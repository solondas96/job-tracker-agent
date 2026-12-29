"""https://remotive.com/api/remote-jobs - at most 4 calls a day; link back and name Remotive."""

import httpx

from app.collector.http import FeedError, get_json
from app.collector.sources.base import RawPosting, from_iso
from app.matching.text import html_to_text


class Remotive:
    source = name = "remotive"
    site = "Remotive"
    from_employer = False
    complete = True

    def fetch(self, client: httpx.Client) -> list[RawPosting]:
        data = get_json(client, "https://remotive.com/api/remote-jobs")
        if not isinstance(data, dict) or not isinstance(data.get("jobs"), list):
            raise FeedError("The response format changed: no jobs list")
        return [self.parse(job) for job in data["jobs"]]

    def parse(self, job: dict) -> RawPosting:
        return RawPosting(
            external_id=str(job["id"]),
            url=job["url"],
            apply_url=job["url"],
            title=job["title"],
            company=job["company_name"],
            description=html_to_text(job.get("description") or ""),
            locations=[job.get("candidate_required_location") or ""],
            posted_at=from_iso(job.get("publication_date")),
            salary_text=(job.get("salary") or "").strip()[:200],
        )

    def find_closed(self, client: httpx.Client, external_ids: list[str]) -> set[str]:
        return set()
