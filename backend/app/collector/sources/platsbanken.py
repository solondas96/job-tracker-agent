"""https://jobsearch.api.jobtechdev.se - open data from Sweden's public employment service. No key needed."""

import httpx

from app.collector.http import FeedError, get_json
from app.collector.sources.base import RawPosting, from_iso
from app.matching.workplace import named_employment, workplace_from_place

URL = "https://jobsearch.api.jobtechdev.se/search"
QUERIES = ["data engineer", "dataingenjör", "data architect", "dataarkitekt", "data platform", "analytics engineer"]
PAGE = 100
MAX_PAGES = 5


class Platsbanken:
    source = name = "platsbanken"
    site = "Platsbanken"
    from_employer = found = False
    complete = True

    def fetch(self, client: httpx.Client) -> list[RawPosting]:
        found: dict[str, RawPosting] = {}
        for query in QUERIES:
            for page in range(MAX_PAGES):
                data = get_json(client, URL, params={"q": query, "limit": PAGE, "offset": page * PAGE})
                if not isinstance(data, dict) or not isinstance(data.get("hits"), list):
                    raise FeedError("The response format changed: no hits list")
                found |= {str(job["id"]): self.parse(job) for job in data["hits"]}
                if len(data["hits"]) < PAGE:
                    break
        return list(found.values())

    def parse(self, job: dict) -> RawPosting:
        place = job.get("workplace_address") or {}
        kinds = [(job.get(k) or {}).get("label") or "" for k in ("employment_type", "working_hours_type")]
        employer = job.get("employer") or {}
        return RawPosting(
            external_id=str(job["id"]),
            url=job["webpage_url"],
            apply_url=(job.get("application_details") or {}).get("url") or job["webpage_url"],
            title=job["headline"],
            company=employer.get("name") or employer.get("workplace") or "Not named",
            description=(job.get("description") or {}).get("text") or "",
            locations=[", ".join(x for x in (place.get("municipality"), "Sweden") if x)],
            workplace=workplace_from_place(job["headline"]),
            employment=named_employment(" ".join(kinds)),
            posted_at=from_iso(job.get("publication_date")),
        )

    def find_closed(self, client: httpx.Client, external_ids: list[str]) -> set[str]:
        return set()
