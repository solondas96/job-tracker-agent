"""Career sites of individual companies, read from the public feeds of their hiring software."""

import re
from functools import lru_cache
from pathlib import Path

import httpx
import yaml

from app.collector.http import FeedError, get_json
from app.collector.sources.base import (
    RawPosting,
    from_iso,
    from_timestamp,
    remote_segments,
    to_int,
)
from app.matching.places import countries_in_location
from app.matching.text import html_to_text
from app.matching.workplace import (
    REMOTE,
    REMOTE_WORD,
    UNSTATED,
    named_employment,
    named_workplace,
    workplace_from_place,
)

COMPANIES_FILE = Path(__file__).parents[2] / "companies.yaml"


class CompanyFeed:
    source: str
    from_employer = True
    complete = True

    def __init__(self, board: str, company: str):
        self.board = board
        self.company = company
        self.name = f"{self.source}:{board}"
        self.site = f"{company} careers"

    def find_closed(self, client: httpx.Client, external_ids: list[str]) -> set[str]:
        return set()


class Greenhouse(CompanyFeed):
    source = "greenhouse"

    def fetch(self, client: httpx.Client) -> list[RawPosting]:
        url = f"https://boards-api.greenhouse.io/v1/boards/{self.board}/jobs"
        data = get_json(client, url, params={"content": "true"})
        if not isinstance(data, dict) or not isinstance(data.get("jobs"), list):
            raise FeedError("The response format changed: no jobs list")
        return [self.parse(job) for job in data["jobs"]]

    def parse(self, job: dict) -> RawPosting:
        location = (job.get("location") or {}).get("name") or ""
        extra = {(x.get("name") or "").lower(): str(x.get("value") or "") for x in job.get("metadata") or []}
        # Employers name these optional fields themselves, so any likely name is tried.
        place = next(
            (v for k, v in extra.items() if re.search(r"workplace|remote|work (type|model|arrangement)", k)), ""
        )
        kind = next((v for k, v in extra.items() if re.search(r"employment|time type|job type|contract", k)), "")
        workplace = workplace_from_place(f"{location} {job['title']}")
        offices = [o.get("name") or "" for o in job.get("offices") or []]
        locations = remote_segments(location)
        if not any(countries_in_location(x) for x in locations):
            locations += [o for o in offices if REMOTE_WORD.search(o)]
        return RawPosting(
            external_id=str(job["id"]),
            url=job["absolute_url"],
            apply_url=job["absolute_url"],
            title=job["title"],
            company=self.company,
            description=html_to_text(job.get("content") or ""),
            locations=locations,
            workplace=workplace if workplace != UNSTATED else named_workplace(place),
            employment=named_employment(kind),
            posted_at=from_iso(job.get("first_published") or job.get("updated_at")),
        )


class Lever(CompanyFeed):
    source = "lever"

    def fetch(self, client: httpx.Client) -> list[RawPosting]:
        data = get_json(client, f"https://api.lever.co/v0/postings/{self.board}", params={"mode": "json"})
        if not isinstance(data, list):
            raise FeedError("The response format changed: expected a list")
        return [self.parse(job) for job in data]

    def parse(self, job: dict) -> RawPosting:
        categories = job.get("categories") or {}
        listed = categories.get("allLocations") or [categories.get("location") or ""]
        workplace = named_workplace(job.get("workplaceType"))
        if workplace == UNSTATED:
            workplace = workplace_from_place("; ".join([*listed, job["text"]]))
        parts = [job.get("descriptionPlain") or ""]
        for section in job.get("lists") or []:
            parts += [section.get("text") or "", html_to_text(section.get("content") or "")]
        parts.append(job.get("additionalPlain") or "")
        salary = job.get("salaryRange") or {}
        interval = (salary.get("interval") or "").lower()
        return RawPosting(
            external_id=job["id"],
            url=job["hostedUrl"],
            apply_url=job.get("applyUrl") or job["hostedUrl"],
            title=job["text"],
            company=self.company,
            description="\n".join(p for p in parts if p),
            locations=remote_segments("; ".join(x for x in listed if x)),
            workplace=workplace,
            employment=named_employment(categories.get("commitment")),
            posted_at=from_timestamp(job.get("createdAt"), milliseconds=True),
            salary_min=to_int(salary.get("min")),
            salary_max=to_int(salary.get("max")),
            salary_currency=salary.get("currency"),
            salary_period=next((p for p in ("year", "month", "week", "day", "hour") if p in interval), None),
        )


class Ashby(CompanyFeed):
    source = "ashby"

    def fetch(self, client: httpx.Client) -> list[RawPosting]:
        url = f"https://api.ashbyhq.com/posting-api/job-board/{self.board}"
        data = get_json(client, url, params={"includeCompensation": "true"})
        if not isinstance(data, dict) or not isinstance(data.get("jobs"), list):
            raise FeedError("The response format changed: no jobs list")
        return [self.parse(job) for job in data["jobs"] if job.get("isListed", True)]

    def parse(self, job: dict) -> RawPosting:
        secondary = job.get("secondaryLocations") or []
        listed = [job.get("location") or ""] + [
            x.get("location") or "" if isinstance(x, dict) else str(x) for x in secondary
        ]
        locations = remote_segments("; ".join(x for x in listed if x))
        address = ((job.get("address") or {}).get("postalAddress") or {}).get("addressCountry")
        vague = not any(countries_in_location(x) or "anywhere" in x.lower() for x in locations)
        if address and vague:
            locations.append(address)
        workplace = named_workplace(job.get("workplaceType"))
        if workplace == UNSTATED:
            workplace = REMOTE if job.get("isRemote") else workplace_from_place("; ".join([*listed, job["title"]]))
        pay = self.salary(job.get("compensation") or {})
        return RawPosting(
            external_id=job["id"],
            url=job["jobUrl"],
            apply_url=job.get("applyUrl") or job["jobUrl"],
            title=job["title"],
            company=self.company,
            description=html_to_text(job.get("descriptionHtml") or "") or job.get("descriptionPlain") or "",
            locations=locations,
            workplace=workplace,
            employment=named_employment(job.get("employmentType")),
            posted_at=from_iso(job.get("publishedAt")),
            salary_min=to_int(pay.get("minValue")),
            salary_max=to_int(pay.get("maxValue")),
            salary_currency=pay.get("currencyCode"),
            salary_period=(pay.get("interval") or "1 YEAR").split()[-1].lower(),
        )

    @staticmethod
    def salary(compensation: dict) -> dict:
        components = list(compensation.get("summaryComponents") or [])
        for tier in compensation.get("compensationTiers") or []:
            components += tier.get("components") or []
        return next((c for c in components if c.get("compensationType") == "Salary"), {})


KINDS: dict[str, type[CompanyFeed]] = {"greenhouse": Greenhouse, "lever": Lever, "ashby": Ashby}


@lru_cache
def load_companies(path: Path = COMPANIES_FILE) -> tuple[CompanyFeed, ...]:
    data = yaml.safe_load(path.read_text())
    return tuple(KINDS[kind](board, company) for kind, boards in data.items() for board, company in boards.items())
