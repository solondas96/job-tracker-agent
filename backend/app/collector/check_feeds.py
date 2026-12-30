"""Read every feed once and report what works.

`python -m app.collector.check_feeds` prints counts.
Add `--jobs` to also list how each job from company career sites was labelled.
"""

import argparse
import re
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

from app.collector.http import FeedError, make_client
from app.collector.run import SEARCH_COUNTRIES, is_wanted
from app.collector.sources.companies import load_companies
from app.collector.sources.himalayas import Himalayas
from app.collector.sources.jobicy import Jobicy
from app.collector.store import classify, kind_of_job
from app.matching.roles import match_role
from app.matching.text import sentences, shorten

# Sentences printed so that a person can judge the label.
LOCATION_HINT = re.compile(
    r"\b(remote|hybrid|onsite|on-site|based in|reside|located|authori[sz]ed|worldwide|hire)\b", re.I
)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--jobs", action="store_true")
    arguments = parser.parse_args()
    feeds = [*load_companies(), Himalayas(SEARCH_COUNTRIES), Jobicy()]
    broken = []
    with make_client() as client, ThreadPoolExecutor(max_workers=6) as pool:
        for feed, future in [(f, pool.submit(f.fetch, client)) for f in feeds]:
            try:
                postings = future.result()
            except (FeedError, KeyError, TypeError, ValueError, AttributeError) as error:
                broken.append(feed.name)
                print(f"BROKEN {feed.name}: {type(error).__name__} {error}")
                continue
            labels: Counter[str] = Counter()
            for p in postings:
                if not is_wanted(p):
                    if (
                        arguments.jobs
                        and feed.from_employer
                        and re.search(r"\bdata\b.*\b(engineer|architect)", p.title, re.I)
                    ):
                        print(f"  SKIP | {p.title}")
                    continue
                workplace, found = classify(feed, p)
                level = match_role(p.title).level
                label = "open" if "IN" in found.allowed else found.scope
                labels[f"{workplace} {label}"] += 1
                if arguments.jobs and feed.from_employer:
                    kind = kind_of_job(p, workplace)["employment"]
                    print(
                        f"  {workplace}, {kind}, {level}, {label} | {p.title} | {'; '.join(p.locations)} | {found.evidence}"
                    )
                    for text in [s for s in sentences(p.description) if LOCATION_HINT.search(s)][:5]:
                        print(f"      > {shorten(text, 200)}")
            print(f"OK {feed.name}: {len(postings)} jobs, {sum(labels.values())} matched {dict(labels)}")
    print(f"{len(feeds) - len(broken)} of {len(feeds)} feeds work. Broken: {', '.join(broken) or 'none'}")
    boards_broken = {"himalayas", "jobicy"} & set(broken)
    return 1 if boards_broken or len(broken) > len(feeds) / 10 else 0


if __name__ == "__main__":
    sys.exit(main())
