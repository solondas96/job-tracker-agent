"""https://jobicy.com/api/jobs - last 7 days only; keep the Jobicy link and credit."""

import httpx

from app.collector.http import FeedError, get_json
from app.collector.sources.base import RawPosting, from_iso, text_for, to_int
from app.matching.text import html_to_text
from app.matching.workplace import named_employment

URL = "https://jobicy.com/api/jobs"
MAX_PAGES = 60


class Jobicy:
    source = name = "jobicy"
    site = "Jobicy"
    from_employer = found = False
    complete = False

    def fetch(self, client: httpx.Client) -> list[RawPosting]:
        found: list[RawPosting] = []
        params: dict = {"count": 200}
        for _ in range(MAX_PAGES):
            data = get_json(client, URL, params=params)
            if not isinstance(data, dict) or not isinstance(data.get("jobs"), list):
                raise FeedError("The response format changed: no jobs list")
            found += [self.parse(job) for job in data["jobs"]]
            if not data.get("hasMore") or not data.get("nextCursor"):
                break
            params = {"count": 200, "cursor": data["nextCursor"]}
        return found

    def parse(self, job: dict) -> RawPosting:
        geo = job.get("jobGeo") or ""
        kind = job.get("jobType") or ""
        return RawPosting(
            external_id=str(job["id"]),
            url=job["url"],
            apply_url=job["url"],
            title=html_to_text(job["jobTitle"]),
            company=html_to_text(job["companyName"]),
            description=text_for(html_to_text(job["jobTitle"]), job.get("jobDescription") or job.get("jobExcerpt")),
            locations=[", ".join(geo) if isinstance(geo, list) else geo],
            employment=named_employment(" ".join(kind) if isinstance(kind, list) else kind),
            posted_at=from_iso(job.get("pubDate")),
            salary_min=to_int(job.get("salaryMin")),
            salary_max=to_int(job.get("salaryMax")),
            salary_currency=job.get("salaryCurrency"),
            salary_period=job.get("salaryPeriod"),
        )

    def find_closed(self, client: httpx.Client, external_ids: list[str]) -> set[str]:
        closed = set()
        for start in range(0, len(external_ids), 100):
            ids = ",".join(external_ids[start : start + 100])
            data = get_json(client, f"{URL}/status", params={"ids": ids})
            closed |= {str(j["id"]) for j in data.get("jobs", []) if j.get("status") == "closed"}
        return closed
