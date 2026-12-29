"""Read every feed once, without a database, and report what works.

`python -m app.collector.check_feeds` prints counts.
Add `--jobs` to also list how each job from company career sites was labelled.
"""

import argparse
import re
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

from app.collector.http import FeedError, make_client
from app.collector.run import is_wanted
from app.collector.sources.companies import load_companies
from app.collector.sources.himalayas import Himalayas
from app.collector.sources.jobicy import Jobicy
from app.collector.sources.remotive import Remotive
from app.matching.eligibility import OFFICE_DAYS, decide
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
    feeds = [*load_companies(), Himalayas(["IN", "AE"]), Jobicy(), Remotive()]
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
                    if arguments.jobs and feed.from_employer and p.remote and "data" in p.title.lower():
                        office = match_role(p.title) and OFFICE_DAYS.search(p.description)
                        print(f"  SKIP | {p.title} | {'office: ' + office[0] if office else 'title'}")
                    continue
                found = decide(
                    site=feed.site,
                    title=p.title,
                    locations=p.locations,
                    description=p.description,
                    worldwide_claim=p.worldwide_claim,
                )
                label = "open" if "IN" in found.allowed else found.scope
                labels[label] += 1
                if arguments.jobs and feed.from_employer:
                    print(f"  {label} | {p.title} | {'; '.join(p.locations)} | {found.evidence}")
                    for text in [s for s in sentences(p.description) if LOCATION_HINT.search(s)][:5]:
                        print(f"      > {shorten(text, 200)}")
            print(f"OK {feed.name}: {len(postings)} jobs, {sum(labels.values())} matched {dict(labels)}")
    print(f"{len(feeds) - len(broken)} of {len(feeds)} feeds work. Broken: {', '.join(broken) or 'none'}")
    boards_broken = {"himalayas", "jobicy", "remotive"} & set(broken)
    return 1 if boards_broken or len(broken) > len(feeds) / 10 else 0


if __name__ == "__main__":
    sys.exit(main())
