"""Temporary: counts India and Gulf coverage in the published list, and tries hiring sites not read today."""
import gzip, json, random, re, sys, time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import httpx
sys.path.insert(0, "backend")
from app.matching.roles import match_role
from app.matching.places import find_countries
SITE = "https://solondas96.github.io/job-tracker-agent/data/jobs.json"
GCC = {"AE", "SA", "QA", "KW", "BH", "OM"}
c = httpx.Client(timeout=40, follow_redirects=True, headers={"User-Agent": "job-tracker-agent/1.0"})
d = c.get(SITE).json()
jobs = d["jobs"]
P = lambda *a: print("M|", *a, flush=True)
SEN = {"senior", "lead", "staff", "principal", "architect"}
def group(j):
    a = set(j["allowed_countries"])
    if j["workplace"] == "remote" and j["scope"] == "worldwide": return "remote worldwide"
    if j["scope"] == "unclear": return "unclear " + ("remote" if j["workplace"] == "remote" else "office")
    r = "remote" if j["workplace"] == "remote" else "office"
    if "IN" in a and (a & GCC): return r + " India+Gulf"
    if "IN" in a: return r + " India"
    if a & GCC: return r + " Gulf"
    return r + " elsewhere"
P("jobs", len(jobs), "runs", [(r["started_at"], r["finished_at"], r["status"], r["new_jobs"], r["closed_jobs"]) for r in d["runs"][:20]])
P("waiting", Counter(x.split(":")[0] for x in d["waiting"] or []))
by = defaultdict(list)
for j in jobs: by[group(j)].append(j)
for g, js in sorted(by.items(), key=lambda x: -len(x[1])):
    n = len(js)
    P(g, n, "senior+", sum(j["level"] in SEN for j in js), "companies", len({j["company"] for j in js}),
      "pay%", round(100*sum(j["salary_usd_year"] is not None for j in js)/n), "visa%", round(100*sum(j["visa"] != "unstated" for j in js)/n),
      dict(Counter(p["source"] for j in js for p in j["postings"]).most_common()))
P("one-country offices", Counter(j["allowed_countries"][0] for j in jobs if j["workplace"] != "remote" and len(j["allowed_countries"]) == 1).most_common(25))
for k, s in (("India", {"IN"}), ("AE", {"AE"}), ("SA", {"SA"}), ("Gulf", GCC)):
    js = [j for j in jobs if s & set(j["allowed_countries"]) and len(j["allowed_countries"]) <= 6]
    P("named", k, len(js), "top companies", Counter(j["company"] for j in js).most_common(25))
    P("found within 14d of posting", k, sum(1 for j in js if j["posted_at"] and j["posted_at"] > "2026-12-16"))
P("pay by source", {s: (sum(j["salary_usd_year"] is not None for j in js), len(js)) for s in {p["source"] for j in jobs for p in j["postings"]} for js in [[j for j in jobs if j["postings"][0]["source"] == s]]})
P("pay by country", [(k, sum(j["salary_usd_year"] is not None for j in jobs if j["allowed_countries"] == [k]), sum(j["allowed_countries"] == [k] for j in jobs)) for k, _ in Counter(j["allowed_countries"][0] for j in jobs if len(j["allowed_countries"]) == 1).most_common(15)])
P("pay text only", sum(bool(j["salary_text"]) and j["salary_usd_year"] is None for j in jobs))
need = [j for j in jobs if j["workplace"] != "remote" and j["allowed_countries"] and "IN" not in j["allowed_countries"]]
P("visa matters (office outside India)", len(need), Counter(j["visa"] for j in need), "in Gulf", sum(bool(GCC & set(j["allowed_countries"])) for j in need), "GB", sum("GB" in j["allowed_countries"] for j in need), "US", sum("US" in j["allowed_countries"] for j in need))
P("visa counts all", Counter(j["visa"] for j in jobs), "uk sponsor companies", sum(x["uk_sponsor"] for x in d["companies"]))
# How well would a guess from similar jobs do? Leave one out, same country and level, at least 5 others.
import statistics as st
G = defaultdict(list)
for j in jobs:
    if j["salary_usd_year"] and len(j["allowed_countries"]) == 1: G[j["allowed_countries"][0], j["level"]].append(j["salary_usd_year"])
hit = tot = 0; err = []
for v in G.values():
    if len(v) < 8: continue
    for i, x in enumerate(v):
        o = sorted(v[:i]+v[i+1:]); lo, hi = o[len(o)//4], o[3*len(o)//4]; tot += 1; hit += lo <= x <= hi; err.append(abs(st.median(o)-x)/x)
P("pay guess", {"n": tot, "inside middle half": hit, "median error": round(st.median(err), 3) if err else None})
P("could be guessed", sum(1 for j in jobs if not j["salary_usd_year"] and len(j["allowed_countries"]) == 1 and len(G[j["allowed_countries"][0], j["level"]]) >= 8), "of", sum(not j["salary_usd_year"] for j in jobs), "groups", {f"{a}/{b}": len(v) for (a, b), v in G.items() if len(v) >= 8})
have = {re.sub(r"\W", "", j["company"].lower()) for j in jobs}

# Which other hiring systems exist in the open web archive, and how many companies use each
IDX = "https://data.commoncrawl.org/cc-index/collections"
PRE = {"workday": "com,myworkdayjobs,", "zohorecruit.com": "com,zohorecruit,", "zohorecruit.in": "in,zohorecruit,", "keka": "com,keka,", "darwinbox": "in,darwinbox,", "darwinbox.com": "com,darwinbox,",
       "oracle": "com,oraclecloud,fa,", "teamtailor": "com,teamtailor,", "bamboohr": "com,bamboohr,", "freshteam": "com,freshteam,", "personio": "com,personio,jobs,", "personio.de": "de,personio,jobs,", "eightfold": "ai,eightfold,", "icims": "com,icims,", "peoplestrong": "com,peoplestrong,", "bayzat": "com,bayzat,", "breezy": "hr,breezy,"}
crawl = c.get("https://index.commoncrawl.org/collinfo.json").json()[0]["id"]
blocks = defaultdict(list); before = None
with c.stream("GET", f"{IDX}/{crawl}/indexes/cluster.idx", timeout=180) as r:
    for line in r.iter_lines():
        key, f, s, l, *_ = line.split("\t"); b = (f, int(s), int(l))
        for k, p in PRE.items():
            if before and before[0] < p <= key: blocks[k].append(before[1])
            if key.startswith(p): blocks[k].append(b)
        before = (key, b)
sites = defaultdict(set)
for k, bs in blocks.items():
    bs = list(dict.fromkeys(bs))
    if len(bs) > 60: bs = random.Random(1).sample(bs, 60)
    for f, s, l in bs:
        t = gzip.decompress(c.get(f"{IDX}/{crawl}/indexes/{f}", headers={"Range": f"bytes={s}-{s+l-1}"}).content).decode("utf8", "replace")
        for line in t.splitlines():
            if not line.startswith(PRE[k]): continue
            m = re.search(r'"url": "https?://([^/"]+)/?([^"?#]*)', line)
            if not m: continue
            if k == "workday":
                parts = [x for x in m[2].split("/") if x and not re.fullmatch(r"[a-z]{2}-[A-Z]{2}", x)]
                if parts and parts[0] not in ("wday", "robots.txt"): sites[k].add((m[1], parts[0]))
            else: sites[k].add(m[1])
    P("archive", k, "blocks", len(blocks[k]), "sites", len({x[0] if isinstance(x, tuple) else x for x in sites[k]}))
P("robots workday", c.get("https://nvidia.wd5.myworkdayjobs.com/robots.txt").text[:400].replace("\n", " / "))
wd = {}
for h, s in sorted(sites["workday"]): wd.setdefault(h, []).append(s)
hosts = random.Random(2).sample(sorted(wd), min(500, len(wd)))
def search(h):
    out, status = [], None
    for s in wd[h][:2]:
        try:
            r = c.post(f"https://{h}/wday/cxs/{h.split('.')[0]}/{s}/jobs", json={"appliedFacets": {}, "limit": 20, "offset": 0, "searchText": "data engineer"})
            status = r.status_code
            if status == 200: out += [(h.split(".")[0], p.get("title", ""), p.get("locationsText") or "", p.get("postedOn") or "") for p in r.json().get("jobPostings", [])]
            time.sleep(.3)
        except Exception as e: status = type(e).__name__
    return status, out
with ThreadPoolExecutor(6) as pool: res = list(pool.map(search, hosts))
P("workday sample", len(hosts), "answers", Counter(s for s, _ in res))
m = list({x for _, o in res for x in o if match_role(x[1])})
P("workday data jobs (first 20 per site)", len(m), "from", len({x[0] for x in m}))
P("India", sum("IN" in find_countries(x[2]) for x in m), "Gulf", sum(bool(GCC & find_countries(x[2])) for x in m), "several locations", sum(bool(re.match(r"\d+ Loc", x[2])) for x in m))
for x in m:
    if (GCC | {"IN"}) & find_countries(x[2]): P("  ", *x)
def zoho(h):
    try:
        r = c.get(f"https://{h}/jobs/Careers"); return r.status_code, len(re.findall(r"data engineer", r.text, re.I)), h
    except Exception as e: return type(e).__name__, 0, h
for k in ("zohorecruit.com", "zohorecruit.in"):
    hs = random.Random(3).sample(sorted(sites[k]), min(80, len(sites[k])))
    with ThreadPoolExecutor(4) as pool: z = list(pool.map(zoho, hs))
    P(k, "sample", len(hs), Counter(x[0] for x in z), "mention data engineer", [x[2] for x in z if x[1]])
P("oracle hosts", sorted(sites["oracle"])[:15]); P("keka", sorted(sites["keka"])[:15]); P("robots zoho", c.get("https://careers.zohorecruit.com/robots.txt").text[:300].replace("\n", " / "))
for name in ("workday",):
    P("known India/Gulf employers on workday", [h for h in wd if re.match(r"(walmart|target|mastercard|adobe|salesforce|nvidia|dell|hpe|intel|citi|wf|pwc|accenture|mashreq|adnoc|emirates|etihad|noon|majid|aldar|du|fab|careem|deloitte|kpmg|philips|sanofi|astrazeneca|novartis|gsk|visa|paypal|expedia|cisco|autodesk)\b", h)])
