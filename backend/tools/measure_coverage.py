"""Measure how many data engineering jobs more sources and wider rules would find. Used once, for planning."""

import gzip
import random
import re
import sys
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import httpx

from app.collector.sources.companies import load_companies
from app.matching.places import countries_in_location
from app.matching.roles import EXCLUDED, FAMILIES

JUNIOR = re.compile(r"\bintern(ship)?\b|\bjunior\b|\bjr\b|\bassociate\b|\bgraduate\b|\bentry[- ]level\b|\btrainee\b|\bapprentice|\bstudent\b", re.I)
SENIOR = re.compile(r"\b(senior|sr|snr|lead|staff|principal|architect|expert|iii|iv)\b", re.I)
MANAGER = re.compile(r"\b(manager|director|head|vp)\b", re.I)
REMOTE = re.compile(r"\b(remote|anywhere|work from home|home[- ]based)\b", re.I)
HYBRID = re.compile(r"\bhybrid\b|\b\d (days?|times) (a|per|each) week (in|at|from) (the|our) office|days? (in|at) the office", re.I)
client = httpx.Client(timeout=25, follow_redirects=True, headers={"User-Agent": "job-tracker-agent/1.0"})


def role(title):
    if not any(p.search(title) for _, p in FAMILIES):
        return None
    found = EXCLUDED.search(title)
    if found and MANAGER.search(title) and re.search(r"data (engineering|platform|architecture)", title, re.I):
        return "manager"
    if found and not JUNIOR.fullmatch(found[0]):
        return None
    return "junior" if JUNIOR.search(title) else "senior" if SENIOR.search(title) else "unstated"


def get(url, **kw):
    for wait in (2, 6, 0):
        try:
            r = client.get(url, **kw)
        except httpx.HTTPError:
            time.sleep(wait)
            continue
        if r.status_code != 429 and r.status_code < 500:
            return r
        time.sleep(wait)
    return None


def read(kind, board):
    """(total jobs, [(title, location, workplace, type, countries)]) or None when the board is gone."""
    out = []
    if kind == "greenhouse":
        r = get(f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs", params={"content": "true"})
        jobs = r.json().get("jobs", []) if r and r.status_code == 200 else None
        for j in jobs or []:
            if (level := role(j["title"])) is None:
                continue
            loc = (j.get("location") or {}).get("name") or ""
            head = f"{loc} {j['title']}"
            place = "remote" if REMOTE.search(head) else "hybrid" if HYBRID.search(head + (j.get("content") or "")) else "not stated"
            out.append((j["title"], loc, place, "", level))
    elif kind == "lever":
        r = get(f"https://api.lever.co/v0/postings/{board}", params={"mode": "json"})
        jobs = r.json() if r and r.status_code == 200 else None
        for j in jobs or []:
            if (level := role(j["text"])) is None:
                continue
            c = j.get("categories") or {}
            out.append((j["text"], c.get("location") or "", j.get("workplaceType") or "not stated", c.get("commitment") or "", level))
    elif kind == "ashby":
        r = get(f"https://api.ashbyhq.com/posting-api/job-board/{board}")
        jobs = r.json().get("jobs", []) if r and r.status_code == 200 else None
        for j in jobs or []:
            if (level := role(j["title"])) is None:
                continue
            out.append((j["title"], j.get("location") or "", (j.get("workplaceType") or ("remote" if j.get("isRemote") else "not stated")).lower(), j.get("employmentType") or "", level))
    elif kind == "smartrecruiters":
        r = get(f"https://api.smartrecruiters.com/v1/companies/{board}/postings", params={"limit": 100, "q": "data"})
        d = r.json() if r and r.status_code == 200 else None
        jobs = d and d.get("content", [])
        for j in jobs or []:
            if (level := role(j["name"])) is None:
                continue
            l = j.get("location") or {}
            place = "remote" if l.get("remote") else "hybrid" if l.get("hybrid") else "on-site"
            out.append((j["name"], f"{l.get('city')}, {(l.get('country') or '').upper()}", place, (j.get("typeOfEmployment") or {}).get("label") or "", level))
    elif kind == "recruitee":
        r = get(f"https://{board}.recruitee.com/api/offers/")
        jobs = r.json().get("offers", []) if r and r.status_code == 200 else None
        for j in jobs or []:
            if (level := role(j["title"])) is None:
                continue
            place = "remote" if j.get("remote") else "hybrid" if j.get("hybrid") else "on-site" if j.get("on_site") else "not stated"
            out.append((j["title"], j.get("location") or "", place, j.get("employment_type_code") or "", level))
    elif kind == "workable":
        r = get(f"https://www.workable.com/api/accounts/{board}")
        jobs = r.json().get("jobs", []) if r and r.status_code == 200 else None
        for j in jobs or []:
            if (level := role(j["title"])) is None:
                continue
            out.append((j["title"], f"{j.get('city')}, {j.get('country')}", "remote" if j.get("telecommuting") else "not stated", j.get("employment_type") or "", level))
    return None if jobs is None else (len(jobs), out)


# Sorted keys that Common Crawl, an open archive of the web, files each hiring site under.
SITES = {
    "greenhouse": ["io,greenhouse,boards)/", "io,greenhouse,job-boards)/"],
    "lever": ["co,lever,jobs)/"],
    "ashby": ["com,ashbyhq,jobs)/"],
    "smartrecruiters": ["com,smartrecruiters,jobs)/", "com,smartrecruiters,careers)/"],
    "workable": ["com,workable,apply)/"],
    "recruitee": ["com,recruitee,"],
}
DATA = "https://data.commoncrawl.org"


def discover(kinds):
    """Company boards per hiring site, read from the crawl's own index files."""
    listing = client.get("https://index.commoncrawl.org/collinfo.json", timeout=60)
    crawl = listing.json()[0]["id"] if listing.status_code == 200 else "CC-MAIN-2026-47"
    root = f"{DATA}/cc-index/collections/{crawl}/indexes"
    print(crawl, flush=True)
    blocks, last = {k: [] for k in kinds}, None
    with client.stream("GET", f"{root}/cluster.idx", timeout=120) as r:
        print("cluster.idx", r.status_code, r.headers.get("content-length"), flush=True)
        r.raise_for_status()
        for line in r.iter_lines():
            key, file, start, length, *_ = line.split("\t")
            for k in kinds:
                for prefix in SITES[k]:
                    # The block before the first match can also hold the start of the range.
                    if key.startswith(prefix) or (last and last[0] < prefix <= key):
                        for block in ([last] if last and not last[0].startswith(prefix) else []) + [(key, file, start, length)]:
                            if block not in blocks[k]:
                                blocks[k].append(block)
            last = (key, file, start, length)
    found = {}
    for k in kinds:
        names, every = set(), blocks[k]
        chosen = every if len(every) <= 80 else [every[i * len(every) // 80] for i in range(80)]

        def load(block):
            _, file, start, length = block
            span = f"bytes={start}-{int(start) + int(length) - 1}"
            for wait in (2, 8, 0):
                r = client.get(f"{root}/{file}", headers={"Range": span}, timeout=60)
                if r.status_code == 206:
                    return gzip.decompress(r.content).decode("utf-8", "replace").splitlines()
                time.sleep(wait)
            return []

        with ThreadPoolExecutor(4) as pool:
            for lines in pool.map(load, chosen):
                for line in lines:
                    if not any(line.startswith(x) for x in SITES[k]):
                        continue
                    m = re.search(r'"url": "https?://([^/"]+)/?([^/?#"]*)', line)
                    name = m and (m[1].split(".")[0] if k == "recruitee" else m[2])
                    if name and re.fullmatch(r"[A-Za-z0-9._-]{2,60}", name) and "." not in name[-4:] and name not in ("embed", "www", "api", "docs"):
                        names.add(name if k in ("smartrecruiters", "ashby") else name.lower())
        found[k] = names
        print(k, f"{len(names)} boards found in {len(chosen)} of {len(every)} index blocks", flush=True)
    return found


def report(name, results):
    live = [r for r in results if r]
    rows = [x for _, jobs in live for x in jobs]
    print(f"\n== {name}: {len(live)} of {len(results)} boards answered, {sum(t for t, _ in live)} jobs, {len(rows)} data roles on {sum(1 for _, j in live if j)} boards")
    print("   level", dict(Counter(r[4] for r in rows)))
    print("   workplace", dict(Counter(r[2].lower() for r in rows)))
    print("   type", dict(Counter(r[3].lower() for r in rows).most_common(12)))
    places = Counter(c for r in rows for c in countries_in_location(r[1]) or ["?"])
    print("   countries", dict(places.most_common(14)))
    for r in random.sample(rows, min(8, len(rows))):
        print("     ", r)


def boards():
    known = {}
    for f in load_companies():
        known.setdefault(f.source, []).append(f.board)
    with ThreadPoolExecutor(8) as pool:
        for kind, names in known.items():
            report(f"today's {kind}", list(pool.map(lambda b, k=kind: safe(k, b), names)))


def safe(kind, board):
    try:
        return read(kind, board)
    except Exception:  # planning only: a broken board counts as not answering
        return None


def sample():
    for kind, names in discover(list(SITES)).items():
        picked = random.Random(1).sample(sorted(names), min(250, len(names)))
        started = time.time()
        with ThreadPoolExecutor(8) as pool:
            report(f"random sample of {kind}", list(pool.map(lambda b, k=kind: safe(k, b), picked)))
        print(f"   took {time.time() - started:.0f}s", flush=True)


def open_feeds():
    def show(name, titles, total):
        kept = [t for t in titles if role(t)]
        print(f"\n== {name}: {len(titles)} read of {total}, {len(kept)} data roles; {kept[:4]}")

    def arbeitnow():
        t = []
        for p in range(1, 11):
            r = get("https://www.arbeitnow.com/api/job-board-api", params={"page": p})
            if not r or r.status_code != 200 or not r.json()["data"]:
                break
            t += [j["title"] for j in r.json()["data"]]
            time.sleep(1)
        show("arbeitnow, 10 pages", t, "?")

    def remotive():
        r = get("https://remotive.com/api/remote-jobs", params={"search": "data engineer"})
        show("remotive", [j["title"] for j in r.json()["jobs"]], r.json().get("job-count"))

    def remoteok():
        r = get("https://remoteok.com/api")
        print("remoteok notice:", str(r.json()[0])[:600])
        show("remoteok", [j.get("position", "") for j in r.json()[1:]], "?")

    def muse():
        r = get("https://www.themuse.com/api/public/jobs", params={"category": "Data and Analytics", "page": 1})
        print("muse", r.status_code, r.json().get("page_count"), r.json().get("total"))
        t = []
        for p in range(1, 41):
            r = get("https://www.themuse.com/api/public/jobs", params={"category": "Data and Analytics", "page": p})
            if not r or r.status_code != 200:
                break
            t += [j["name"] for j in r.json()["results"]]
        show("the muse, 40 pages", t, "?")

    def sweden():
        r = get("https://jobsearch.api.jobtechdev.se/search", params={"q": "data engineer", "limit": 100})
        d = r.json()
        show("sweden", [h["headline"] for h in d["hits"]], d["total"])

    def himalayas():
        for q in ("data engineer", "data architect", "analytics engineer"):
            r = get("https://himalayas.app/jobs/api/search", params={"q": q, "sort": "recent"})
            print("himalayas everywhere", q, {k: v for k, v in r.json().items() if k != "jobs"})
            time.sleep(1.1)

    for f in (arbeitnow, remotive, remoteok, muse, sweden, himalayas):
        try:
            f()
        except Exception as e:  # planning only
            print(f"\n== {f.__name__}: {type(e).__name__} {e}")


if __name__ == "__main__":
    what = sys.argv[1]
    {"boards": boards, "feeds": open_feeds, "more": sample}[what]()
