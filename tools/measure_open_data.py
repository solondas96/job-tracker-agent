"""Planning only: do the open data sources answer from here, and what do they hold?"""

import csv
import io
import statistics
import zipfile

import httpx

from app.collector.sources.companies import load_companies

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
    names = [f.company for f in load_companies()]
    api = "https://www.wikidata.org/w/api.php"
    found = with_size = with_field = with_start = with_place = with_site = 0
    misses, picks = [], []
    for name in names:
        hits = client.get(api, params={"action": "wbsearchentities", "search": name, "language": "en", "type": "item", "limit": 7, "format": "json"}).json().get("search", [])
        chosen = None
        if hits:
            entities = client.get(api, params={"action": "wbgetentities", "ids": "|".join(h["id"] for h in hits), "props": "claims|labels|descriptions", "languages": "en", "format": "json"}).json().get("entities", {})
            for h in hits:
                e = entities.get(h["id"], {})
                c = e.get("claims", {})
                label = e.get("labels", {}).get("en", {}).get("value", "")
                if label.lower().split(",")[0].replace(" inc", "").strip(". ") == name.lower() and any(p in c for p in ("P452", "P1128", "P169", "P112", "P2139", "P1454")):
                    chosen = e
                    break
        if not chosen:
            misses.append(name)
            continue
        c = chosen["claims"]
        found += 1
        with_size += "P1128" in c
        with_field += "P452" in c
        with_start += "P571" in c
        with_place += "P159" in c
        with_site += "P856" in c
        picks.append((name, chosen.get("descriptions", {}).get("en", {}).get("value", "")))
    print(f"{found} of {len(names)} companies found; employees {with_size}, industry {with_field}, founded {with_start}, headquarters {with_place}, website {with_site}")
    print("missing", misses[:70])
    print("picked", picks[:60])


def survey():
    r = client.get("https://api.github.com/repos/StackExchange/Survey/contents/packages/archive/2026")
    print(r.status_code)
    files = r.json()
    for f in files:
        print(f.get("name"), f.get("size"), f.get("download_url"))
    pick = next((f for f in files if f["name"].endswith((".zip", ".csv")) and "schema" not in f["name"].lower()), None)
    if not pick:
        return
    body = client.get(pick["download_url"]).content
    if pick["name"].endswith(".zip"):
        z = zipfile.ZipFile(io.BytesIO(body))
        print(z.namelist())
        body = z.read(next(n for n in z.namelist() if n.endswith(".csv") and "schema" not in n.lower() and not n.startswith("__")))
    rows = list(csv.DictReader(io.StringIO(body.decode("utf-8-sig"))))
    print("rows", len(rows), [c for c in rows[0] if c.lower() in ("country", "devtype", "convertedcompyearly", "workexp", "yearscode")])
    pay = lambda r: float(r["ConvertedCompYearly"]) if r.get("ConvertedCompYearly") not in (None, "", "NA") else None
    data = [r for r in rows if "data engineer" in (r.get("DevType") or "").lower()]
    print("data engineers", len(data), "with pay", sum(pay(r) is not None for r in data))
    for country in ("India", "United Arab Emirates", "Germany", "United States of America"):
        for label, group in (("data engineers", data), ("all", rows)):
            values = [pay(r) for r in group if r.get("Country") == country and pay(r)]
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


for name, work in (("rates", rates), ("price levels", prices), ("survey", survey), ("salaries", salaries), ("dubai", dubai), ("wikidata", wikidata)):
    attempt(name, work)
