import collections, gzip, json, random, sys
raw = open(sys.argv[1], "rb").read(); d = json.loads(raw); jobs = d["jobs"]
print("SIZE", len(raw), "gzip", len(gzip.compress(raw, 6)), "jobs", len(jobs)); print("RUN", d["runs"][0]); print("BOARDS", json.dumps(d["boards"]))
print("FEEDS", collections.Counter(f["status"] for f in d["feeds"]))
for key in ("workplace", "employment", "level", "role", "scope"): print(key.upper(), dict(collections.Counter(j[key] for j in jobs)))
print("SOURCE", dict(collections.Counter(p["source"] for j in jobs for p in j["postings"]))); print("MERGED", sum(len(j["postings"]) > 1 for j in jobs))
print("COUNTRY", collections.Counter(c for j in jobs if j["scope"] == "restricted" for c in j["allowed_countries"]).most_common(40))
print("COMPANIES", collections.Counter(j["company"] for j in jobs).most_common(40))
print("DOUBLES", collections.Counter((j["company"], j["title"], j["location_text"]) for j in jobs).most_common(12))
print("PAY", sum(bool(j["salary_usd_year"]) for j in jobs), sorted(j["salary_usd_year"] for j in jobs if j["salary_usd_year"])[:12], sorted(j["salary_usd_year"] for j in jobs if j["salary_usd_year"])[-12:])
if len(sys.argv) < 3:
    for j in random.Random(7).sample(jobs, min(100, len(jobs))):
        print("JOB", " | ".join(map(str, [j["postings"][0]["feed"], j["company"], j["title"], j["role"], j["level"], j["workplace"], j["employment"], j["scope"], ",".join(j["allowed_countries"][:6]), j["location_text"][:70], j["evidence"][:130]])))
