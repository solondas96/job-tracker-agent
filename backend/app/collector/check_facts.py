"""Print what was read from a sample of real postings, beside the sentences it should have come from.

`python -m app.collector.check_facts 100` is for a person to judge the rules in app/matching/facts.py.
"""

import random
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime

from app.collector.http import FeedError, make_client
from app.collector.run import is_wanted
from app.collector.sources.companies import load_boards, load_companies
from app.collector.sources.jobicy import Jobicy
from app.collector.sources.platsbanken import Platsbanken
from app.collector.store import prepare
from app.matching.facts import MENTIONS, heading_of
from app.matching.text import sentences, shorten
from app.site_data import Job

HINTS = {
    "years": re.compile(r"\b(years?|yrs?|jahre?|års?)\b", re.I),
    "visa": re.compile(r"\bvisas?\b|sponsor|work permit", re.I),
    "relocation": re.compile(r"\brelocat", re.I),
    "hours": re.compile(r"time ?zone|overlap|working hours|core hours", re.I),
    "pay": re.compile(r"[$€£₹] ?\d[\d,.]{2,}|\b(USD|EUR|GBP|INR|AED) ?\d|\d ?(USD|EUR|GBP|INR|AED)\b", re.I),
    "languages": re.compile(
        r"\b(fluen|proficien|native)\w*|\b(german|french|dutch|spanish|arabic|swedish|polish|mandarin)\b", re.I
    ),
}


def main() -> int:
    size = int(sys.argv[1]) if len(sys.argv) > 1 else 100
    chance = random.Random(int(sys.argv[2]) if len(sys.argv) > 2 else 1)
    boards = load_boards()
    feeds = [
        *load_companies(),
        *chance.sample(boards, min(len(boards), 300)),
        Jobicy(),
        Platsbanken(),
    ]
    found = []
    with make_client() as client, ThreadPoolExecutor(max_workers=24) as pool:
        for feed, future in [(f, pool.submit(f.fetch, client)) for f in feeds]:
            try:
                found += [(feed, p) for p in future.result() if is_wanted(p)]
            except (FeedError, KeyError, TypeError, ValueError, AttributeError):
                continue
    print(f"{len(found)} postings read", flush=True)
    began = time.monotonic()
    jobs = [prepare(feed, p, datetime.now(UTC)) for feed, p in found]
    print(f"{len(jobs)} jobs understood in {time.monotonic() - began:.1f}s")
    for name in ("must_skills", "nice_skills", "years", "languages", "mentions", "hours", "salary_min"):
        print(f"  {name}: {sum(bool(getattr(j, name)) for j in jobs)}")
    for name in ("visa", "relocation"):
        print(f"  {name}: {[(v, sum(getattr(j, name) == v for j in jobs)) for v in ('offered', 'not_offered')]}")
    for number, at in enumerate(chance.sample(range(len(jobs)), min(size, len(jobs))), 1):
        show(number, jobs[at], found[at][1].description)
    return 0


def show(number: int, job: Job, text: str) -> None:
    hours = job.hours and job.hours.model_dump()
    pay = job.salary_min and (job.salary_min, job.salary_max, job.salary_currency, job.salary_period)
    print(f"\n#{number} {job.title} | {job.company} | {job.postings[0].source}")
    print(
        f"  READ years={job.years} visa={job.visa} relocation={job.relocation} hours={hours} pay={pay} {job.languages} {job.mentions}"
    )
    print(
        f"  READ must={job.must_skills}\n       nice={job.nice_skills}\n       rest={[s for s in job.skills if s not in job.must_skills + job.nice_skills]}"
    )
    headings = [(line, heading_of(line)) for line in text.splitlines()]
    print("  HEADINGS", [f"{kind}: {shorten(line, 50)}" for line, kind in headings if kind][:14])
    for name, pattern in MENTIONS.items():
        if at := pattern.search(text):
            print(f"    {name} > {shorten(text[max(0, at.start() - 40) : at.end() + 40].replace(chr(10), ' / '), 110)}")
    print(
        f"    visa from: {job.visa_evidence}\n    move from: {job.relocation_evidence}\n    years from: {job.years_evidence}"
    )
    for name, hint in HINTS.items():
        for sentence in [s for s in sentences(text) if hint.search(s)][:5]:
            at = hint.search(sentence).start()
            print(f"    {name} > {shorten(sentence[max(0, at - 100) :], 210)}")


if __name__ == "__main__":
    sys.exit(main())
