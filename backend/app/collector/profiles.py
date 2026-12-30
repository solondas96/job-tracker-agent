"""One record for each company with open jobs, for its own page."""

import statistics
from collections import defaultdict
from collections.abc import Iterable
from datetime import date

from app.collector.sources.base import RawPosting
from app.collector.sponsors import key_of
from app.matching.companies import funding, intro, size
from app.matching.text import normalise_company
from app.site_data import Closed, Company, Job

# With fewer, one odd job decides how long a company's jobs seem to stay open.
ENOUGH_CLOSED = 3


def read_companies(postings: Iterable[RawPosting]) -> dict[str, Company]:
    """What the postings of one site say about their companies."""
    said: dict[str, Company] = {}
    for posting in postings:
        id = normalise_company(posting.company)
        company = said.setdefault(id, Company(id=id, names=[]))
        text = posting.description
        if not company.about and (about := intro(posting.company, text)):
            company.about, company.url = about, posting.url
        company.size = company.size or size(posting.company, text)
        company.funding = company.funding or funding(posting.company, text)
    return said


def add_said(all_said: dict[str, Company], more: dict[str, Company]) -> None:
    """Sites come with the employer's own first, so what is already known stays."""
    for id, new in more.items():
        known = all_said.setdefault(id, new)
        if not known.about:
            known.about, known.url = new.about, new.url
        known.size = known.size or new.size
        known.funding = known.funding or new.funding


def list_companies(
    jobs: list[Job], said: dict[str, Company], before: list[Company], sponsors: set[str] | None
) -> list[Company]:
    earlier = {c.id: c for c in before}
    # What was not found this time, perhaps because a site was down, stays as it was.
    known = {id: c.model_copy() for id, c in said.items()}
    add_said(known, earlier)
    names: defaultdict[str, set[str]] = defaultdict(set)
    in_uk: set[str] = set()
    for job in jobs:
        id = normalise_company(job.company)
        names[id].add(job.company)
        if job.scope == "restricted" and "GB" in job.allowed_countries:
            in_uk.add(id)
    companies = []
    for id in sorted(names):
        source = known.get(id) or Company(id=id, names=[])
        if sponsors is None:
            sponsor = id in in_uk and id in earlier and earlier[id].uk_sponsor
        else:
            sponsor = id in in_uk and any(key_of(name) in sponsors for name in names[id])
        companies.append(source.model_copy(update={"names": sorted(names[id]), "uk_sponsor": sponsor}))
    return companies


def add_closed(companies: list[Company], closed: list[Closed]) -> None:
    days: defaultdict[str, list[int]] = defaultdict(list)
    for job in closed:
        stayed = date.fromisoformat(job.closed_on) - date.fromisoformat(job.first_seen_on)
        days[normalise_company(job.company)].append(stayed.days)
    for company in companies:
        stays = days.get(company.id, [])
        company.closed = len(stays)
        company.days_open = round(statistics.median(stays)) if len(stays) >= ENOUGH_CLOSED else None
