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
    text_for,
    to_int,
)
from app.matching.places import countries_in_location, country_name
from app.matching.roles import match_role
from app.matching.text import html_to_text
from app.matching.workplace import (
    HYBRID,
    ONSITE,
    REMOTE,
    REMOTE_WORD,
    UNSTATED,
    named_employment,
    named_workplace,
    workplace_from_place,
)

COMPANIES_FILE = Path(__file__).parents[2] / "companies.yaml"
BOARDS_FILE = Path(__file__).parents[2] / "boards.txt"


class CompanyFeed:
    source: str
    from_employer = True
    complete = True

    def __init__(self, board: str, company: str = ""):
        self.board = board
        self.found = not company
        self.company = company or readable(board)
        self.name = f"{self.source}:{board}"

    @property
    def site(self) -> str:
        return f"{self.company} careers"

    def learn_name(self, name: str | None) -> None:
        """A board found automatically is known only by its address until its first job is read."""
        if self.found and name and name.strip():
            self.company = name.strip()

    def find_closed(self, client: httpx.Client, external_ids: list[str]) -> set[str]:
        return set()


class Greenhouse(CompanyFeed):
    source = "greenhouse"

    def fetch(self, client: httpx.Client) -> list[RawPosting]:
        url = f"https://boards-api.greenhouse.io/v1/boards/{self.board}/jobs"
        data = get_json(client, url, params={"content": "true"})
        if not isinstance(data, dict) or not isinstance(data.get("jobs"), list):
            raise FeedError("The response format changed: no jobs list")
        self.learn_name(next((job.get("company_name") for job in data["jobs"]), None))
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
            description=text_for(job["title"], job.get("content")),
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
            description=text_for(job["title"], job.get("descriptionHtml")) or job.get("descriptionPlain") or "",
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


class SmartRecruiters(CompanyFeed):
    source = "smartrecruiters"
    PAGE = 100

    def fetch(self, client: httpx.Client) -> list[RawPosting]:
        url = f"https://api.smartrecruiters.com/v1/companies/{self.board}/postings"
        jobs: list[dict] = []
        while True:
            data = get_json(client, url, params={"q": "data", "limit": self.PAGE, "offset": len(jobs)})
            if not isinstance(data, dict) or not isinstance(data.get("content"), list):
                raise FeedError("The response format changed: no content list")
            jobs += data["content"]
            if len(data["content"]) < self.PAGE:
                break
        self.learn_name(next(((job.get("company") or {}).get("name") for job in jobs), None))
        # The list has no description, so it is read for the wanted jobs only.
        return [self.parse(get_json(client, f"{url}/{j['id']}") if match_role(j["name"]) else j) for j in jobs]

    def parse(self, job: dict) -> RawPosting:
        place = job.get("location") or {}
        country = country_name((place.get("country") or "").upper())
        sections = ((job.get("jobAd") or {}).get("sections") or {}).values()
        url = job.get("postingUrl") or f"https://jobs.smartrecruiters.com/{self.board}/{job['id']}"
        return RawPosting(
            external_id=str(job["id"]),
            url=url,
            apply_url=job.get("applyUrl") or url,
            title=job["name"],
            company=self.company,
            description="\n".join(text_for(job["name"], (x or {}).get("text")) for x in sections).strip(),
            locations=[", ".join(x for x in (place.get("city"), place.get("region"), country) if x and x != "N/A")],
            workplace=REMOTE if place.get("remote") else HYBRID if place.get("hybrid") else UNSTATED,
            employment=named_employment((job.get("typeOfEmployment") or {}).get("label")),
            posted_at=from_iso(job.get("releasedDate")),
        )


class Workable(CompanyFeed):
    source = "workable"

    def fetch(self, client: httpx.Client) -> list[RawPosting]:
        url = f"https://apply.workable.com/api/v1/widget/accounts/{self.board}"
        data = get_json(client, url, params={"details": "true"})
        if not isinstance(data, dict) or not isinstance(data.get("jobs"), list):
            raise FeedError("The response format changed: no jobs list")
        self.learn_name(data.get("name"))
        return [self.parse(job) for job in data["jobs"]]

    def parse(self, job: dict) -> RawPosting:
        places = job.get("locations") or [job]
        listed = [
            ", ".join(x for x in (p.get("city"), p.get("region") or p.get("state"), p.get("country")) if x)
            for p in places
        ]
        return RawPosting(
            external_id=job["shortcode"],
            url=job["url"],
            apply_url=job.get("application_url") or job["url"],
            title=job["title"],
            company=self.company,
            description=text_for(job["title"], job.get("description")),
            locations=[x for x in listed if x],
            workplace=REMOTE if job.get("telecommuting") else workplace_from_place(job["title"]),
            employment=named_employment(job.get("employment_type")),
            posted_at=from_iso(job.get("published_on") or job.get("created_at")),
        )


class Recruitee(CompanyFeed):
    source = "recruitee"

    def fetch(self, client: httpx.Client) -> list[RawPosting]:
        data = get_json(client, f"https://{self.board}.recruitee.com/api/offers/")
        if not isinstance(data, dict) or not isinstance(data.get("offers"), list):
            raise FeedError("The response format changed: no offers list")
        self.learn_name(next((job.get("company_name") for job in data["offers"]), None))
        return [self.parse(job) for job in data["offers"]]

    def parse(self, job: dict) -> RawPosting:
        text = "\n".join(text_for(job["title"], job.get(part)) for part in ("description", "requirements"))
        places = [job.get("city"), job.get("country") or country_name((job.get("country_code") or "").upper())]
        flags = ((REMOTE, "remote"), (HYBRID, "hybrid"), (ONSITE, "on_site"))
        pay = job.get("salary") or {}
        return RawPosting(
            external_id=str(job["id"]),
            url=job["careers_url"],
            apply_url=job.get("careers_apply_url") or job["careers_url"],
            title=job["title"],
            company=self.company,
            description=text,
            locations=[", ".join(x for x in places if x) or job.get("location") or ""],
            workplace=next((kind for kind, flag in flags if job.get(flag)), UNSTATED),
            employment=named_employment(job.get("employment_type_code")),
            posted_at=from_iso(str(job.get("published_at") or "").replace(" UTC", "")),
            salary_min=to_int(pay.get("min")),
            salary_max=to_int(pay.get("max")),
            salary_currency=pay.get("currency"),
            salary_period=pay.get("period"),
        )


def readable(board: str) -> str:
    """ "acme-data" -> "Acme Data" """
    words = re.sub(r"[-_.]+", " ", board).strip()
    return words.title() if words.islower() else words


KINDS: dict[str, type[CompanyFeed]] = {
    "greenhouse": Greenhouse,
    "lever": Lever,
    "ashby": Ashby,
    "smartrecruiters": SmartRecruiters,
    "workable": Workable,
    "recruitee": Recruitee,
}


@lru_cache
def load_companies(path: Path = COMPANIES_FILE) -> tuple[CompanyFeed, ...]:
    data = yaml.safe_load(path.read_text())
    return tuple(KINDS[kind](board, company) for kind, boards in data.items() for board, company in boards.items())


@lru_cache
def load_boards(path: Path = BOARDS_FILE) -> tuple[CompanyFeed, ...]:
    """Boards found by `app.collector.discover`, without those already chosen by hand."""
    chosen = {f.name.lower() for f in load_companies()}
    lines = path.read_text().split("\n") if path.exists() else []
    feeds = [KINDS[kind](board) for kind, board in (line.split() for line in lines if line.strip())]
    return tuple(f for f in feeds if f.name.lower() not in chosen)
