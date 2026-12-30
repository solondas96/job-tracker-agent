"""Print what postings say about their companies, beside the text it came from, for a person to judge.

`python -m app.collector.check_companies 100 [SEED]` checks the rules in app/matching/companies.py.
"""

import random
import re
import sys
from concurrent.futures import ThreadPoolExecutor

from app.collector.http import FeedError, make_client
from app.collector.run import is_wanted
from app.collector.sources.companies import load_boards, load_companies
from app.collector.sources.jobicy import Jobicy
from app.collector.sources.platsbanken import Platsbanken
from app.collector.sponsors import key_of, read_sponsors
from app.matching.companies import funding, intro, size
from app.matching.text import sentences, shorten

HINTS = re.compile(
    r"\bemployees|team of \d|series [a-h]\b|funding|raised|nasdaq|nyse|backed by|people (?:in|across)", re.I
)


def main() -> int:
    amount = int(sys.argv[1]) if len(sys.argv) > 1 else 100
    chance = random.Random(int(sys.argv[2]) if len(sys.argv) > 2 else 1)
    boards = load_boards()
    feeds = [*load_companies(), *chance.sample(boards, min(len(boards), 700)), Jobicy(), Platsbanken()]
    companies = {}
    with make_client() as client, ThreadPoolExecutor(max_workers=24) as pool:
        for future in [pool.submit(f.fetch, client) for f in feeds]:
            try:
                companies.update({p.company: p for p in future.result() if is_wanted(p)})
            except (FeedError, KeyError, TypeError, ValueError, AttributeError):
                continue
        sponsors = read_sponsors(client) or set()
    read = [
        (p, intro(p.company, p.description), size(p.company, p.description), funding(p.company, p.description))
        for p in companies.values()
    ]
    print(
        f"{len(read)} companies: {sum(bool(r[1]) for r in read)} intro, {sum(bool(r[2]) for r in read)} size, {sum(bool(r[3]) for r in read)} funding"
    )
    print("\nSIZE")
    for p, _, people, _ in read:
        if people:
            print(f"  {p.company} | {people}")
    print("\nFUNDING")
    for p, _, _, money in read:
        if money:
            print(f"  {p.company} | {money}")
    print(f"\nUK REGISTER, {len(sponsors)} names")
    for p in companies.values():
        if re.search(r"\b(?:UK|United Kingdom|London|England|Scotland)\b", "; ".join(p.locations)):
            print(f"  {'yes' if key_of(p.company) in sponsors else 'no '} {p.company} | {'; '.join(p.locations)[:80]}")
    for number, (p, about, _, _) in enumerate(chance.sample(read, min(amount, len(read))), 1):
        print(f"\n#{number} {p.company}\n  INTRO {about or '-'}")
        if not about:
            for line in p.description.splitlines()[:5]:
                print(f"    top > {shorten(line, 170)}")
        for sentence in [s for s in sentences(p.description) if HINTS.search(s)][:4]:
            print(f"    hint > {shorten(sentence, 170)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
