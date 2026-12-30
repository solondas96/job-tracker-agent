"""Planning only: do the open data sources answer from here, and what do they hold?"""

import csv
import io
import random
import re
import statistics
import time
from collections import Counter

import httpx


client = httpx.Client(timeout=90, follow_redirects=True, headers={"User-Agent": "open-data-check/1.0"})


def attempt(name, work):
    print("\n==", name)
    try:
        work()
    except Exception as error:
        print("FAILED", type(error).__name__, str(error)[:200])


def rates():
    for url in ("https://api.frankfurter.dev/v2/rates?base=USD&quotes=INR,AED,EUR,GBP,SGD,SEK", "https://api.frankfurter.dev/v2/currency/aed", "https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR,AED"):
        r = client.get(url)
        print(r.status_code, r.text[:700])


def prices():
    for code in ("PA.NUS.PRVT.PLI", "PA.NUS.PPPC.RF", "PA.NUS.GDP.PLI"):
        r = client.get(f"https://api.worldbank.org/v2/country/IND;ARE;USA/indicator/{code}", params={"format": "json", "mrnev": 1})
        print(code, r.status_code, [(x["country"]["value"], x["date"], x["value"]) for x in (r.json()[1] or [])] if r.status_code == 200 and len(r.json()) > 1 else r.text[:300])


def wikidata():
    jobs = client.get("https://solondas96.github.io/job-tracker-agent/data/jobs.json").json()["jobs"]
    names = sorted({j["company"] for j in jobs})
    print("jobs live", len(jobs), "companies", len(names))
    random.seed(3)
    names = random.sample(names, min(90, len(names)))
    api = "https://www.wikidata.org/w/api.php"
    counts, misses, picks = Counter(), [], []

    def ask(**params):
        for wait in (0, 5, 15):
            time.sleep(wait)
            r = client.get(api, params={**params, "format": "json", "maxlag": 5})
            if r.status_code == 200 and "error" not in r.json():
                return r.json()
        raise RuntimeError(f"{r.status_code} {r.text[:200]}")

    for name in names:
        time.sleep(0.1)
        hits = ask(action="wbsearchentities", search=name, language="en", type="item", limit=5).get("search", [])
        chosen = None
        if hits:
            entities = ask(action="wbgetentities", ids="|".join(h["id"] for h in hits), props="claims|labels|descriptions", languages="en").get("entities", {})
            for h in hits:
                e = entities.get(h["id"], {})
                label = e.get("labels", {}).get("en", {}).get("value", "")
                if re.sub(r"\W|inc$|ltd$", "", label.lower()) == re.sub(r"\W|inc$|ltd$", "", name.lower()) and {"P452", "P1128", "P169", "P112", "P2139", "P1454"} & set(e.get("claims", {})):
                    chosen = e
                    break
        if not chosen:
            misses.append(name)
            continue
        counts["found"] += 1
        for what, p in {"employees": "P1128", "industry": "P452", "founded": "P571", "headquarters": "P159", "website": "P856"}.items():
            counts[what] += p in chosen["claims"]
        picks.append((name, chosen.get("descriptions", {}).get("en", {}).get("value", "")))
    print("of", len(names), counts)
    print("missing", misses)
    print("picked", picks)


def survey():
    r = client.get("https://media.githubusercontent.com/media/StackExchange/Survey/main/packages/archive/2026/survey_results_public.csv")
    rows = list(csv.DictReader(io.StringIO(r.content.decode("utf-8-sig"))))
    print(r.status_code, "rows", len(rows), list(rows[0])[:12], [c for c in rows[0] if re.search("country|devtype|comp|exp", c, re.I)])
    pay = lambda x: float(x["ConvertedCompYearly"]) if x.get("ConvertedCompYearly") not in (None, "", "NA") else None
    data = [x for x in rows if "data engineer" in (x.get("DevType") or "").lower()]
    print("data engineers", len(data), "with pay", sum(pay(x) is not None for x in data))
    for country in ("India", "United Arab Emirates", "Germany", "United States of America"):
        for label, group in (("data engineers", data), ("all", rows)):
            values = [pay(x) for x in group if x.get("Country") == country and pay(x)]
            print(country, label, len(values), statistics.quantiles(values, n=4) if len(values) > 3 else values)


def salaries():
    r = client.get("https://raw.githubusercontent.com/foorilla/ai-jobs-net-salaries/main/salaries.csv")
    rows = list(csv.DictReader(io.StringIO(r.text)))
    print(r.status_code, len(rows), rows[0])
    data = [x for x in rows if "data engineer" in x["job_title"].lower() or "data architect" in x["job_title"].lower()]
    print("data engineers and architects", len(data), "newest year", max(x["work_year"] for x in rows))
    for place in ("IN", "AE", "US", "GB", "DE"):
        v = [float(x["salary_in_usd"]) for x in data if x["employee_residence"] == place]
        print(place, len(v), statistics.quantiles(v, n=4) if len(v) > 3 else v)
    r = client.get("https://api.github.com/repos/foorilla/ai-jobs-net-salaries/commits", params={"per_page": 1}).json()
    print("last change", r[0]["commit"]["committer"]["date"])


def dubai():
    r = client.get("https://www.dubaipulse.gov.ae/data/dld-registration/dld_rent_contracts-open")
    print(r.status_code, r.text[:300])


for name, work in (("survey", survey), ("wikidata", wikidata)):
    attempt(name, work)
