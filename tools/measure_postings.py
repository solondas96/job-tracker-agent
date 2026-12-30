"""Planning only: how often do data job postings state the details we would like to show?"""

import random
import re
import statistics
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

from app.collector.http import get_json, make_client
from app.collector.run import SEARCH_COUNTRIES, is_wanted
from app.collector.sources.arbeitnow import Arbeitnow
from app.collector.sources.companies import load_companies
from app.collector.sources.himalayas import Himalayas
from app.collector.sources.jobicy import Jobicy
from app.collector.sources.platsbanken import Platsbanken
from app.collector.store import JobBook, prepare
from app.matching.skills import PATTERNS
from app.matching.text import sentences, shorten
from datetime import UTC, datetime

FIELDS = {
    "years of experience": r"\b\d{1,2}\s*(?:\+|plus|or more|(?:-|–|to)\s*\d{1,2})?\s*\+?\s*(?:years?|yrs?)\b",
    "visa or work permit mentioned": r"\bvisas?\b|sponsor(?:ship)?\b|work (?:permit|authori[sz]ation)|right to work",
    "visa help offered": r"(?:visa|sponsorship)[^.\n]{0,40}(?:support|assistance|provided|available|offered)|(?:we|will|can|do)\s+(?:\w+\s+){0,2}sponsor\b",
    "visa help refused": r"(?:not|unable to|cannot|can't|no|without)\b[^.\n]{0,60}sponsor|not[^.\n]{0,30}visa",
    "relocation mentioned": r"\brelocat",
    "relocation help offered": r"relocation (?:support|assistance|package|bonus|help|budget|allowance)|(?:support|assist|help)[^.\n]{0,25}relocat",
    "working hours or time zone": r"time ?zones?\b|\b(?:CET|CEST|GMT|UTC|IST|EST|PST|EET)\b|working hours|core hours|overlap",
    "nice-to-have list": r"nice[- ]to[- ]haves?|bonus points|preferred qualif|\bis a plus\b|good to have|desirable",
    "must-have list": r"requirements|qualifications|what you(?:'|’)?ll (?:need|bring)|you have|must[- ]haves?|about you|what we(?:'|’)re looking for",
    "duties list": r"responsibilities|what you(?:'|’)?ll (?:do|be doing)|the role|your (?:role|tasks|mission)|you will",
    "degree": r"\b(?:bachelor|master|b\.?s\.?c?|degree)\b",
    "certification": r"certifi",
    "benefits": r"benefits|perks|what we offer",
    "equity": r"\b(?:equity|stock options?|rsus?|esop)\b",
    "paid leave": r"paid (?:time off|leave|vacation|holiday)|\bpto\b|days (?:of )?(?:annual )?(?:leave|holiday|vacation)|unlimited (?:pto|vacation|leave)",
    "interview steps": r"interview process|hiring process|interview stages|recruitment process",
    "on-call": r"\bon[- ]call\b",
    "travel": r"\btravel(?:ling)?\b",
    "language needed": r"\b(?:fluen\w+|proficien\w+|native)[^.\n]{0,25}\b(?:english|german|french|dutch|spanish|arabic|swedish|polish|portuguese)\b",
    "about the company": r"about (?:us|the company|[A-Z]\w+)|who we are|our mission",
    "funding": r"\bseries [a-f]\b|raised \$|backed by|funding round",
    "company size": r"\b\d[\d,.]*\+?\s*(?:employees|people|colleagues|team ?mates)\b",
    "team size": r"team of (?:\w+ ){0,2}(?:\d+|two|three|four|five|six|seven|eight|nine|ten)\b",
    "warehouse or data size": r"\b(?:petabytes?|terabytes?|\d+\s*[tp]b)\b|billions? of (?:rows|events|records)",
}
RX = {k: re.compile(v, re.I) for k, v in FIELDS.items()}
KNOWN = re.compile("|".join(f"(?:{p.pattern})" for p in PATTERNS.values()), re.I)
TOOLS = [
    "Git", "GitHub", "GitLab", "Jenkins", "CI/CD", "Bash", "Linux", "Golang", "Rust", "C#", "TypeScript", "JavaScript", "NoSQL", "MySQL", "Oracle",
    "SQL Server", "Cassandra", "DynamoDB", "Redis", "Elasticsearch", "Hive", "Presto", "Athena", "Glue", "EMR", "Kinesis", "Lambda", "S3",
    "SageMaker", "Vertex", "Bedrock", "Dataflow", "Dataproc", "Pub/Sub", "Data Factory", "Purview", "Collibra", "Unity Catalog",
    "Great Expectations", "Monte Carlo", "Hudi", "Parquet", "Avro", "Debezium", "Airbyte", "Matillion", "Talend", "SSIS", "NiFi", "Prefect",
    "Beam", "Pandas", "Polars", "DuckDB", "Metabase", "Superset", "Qlik", "SAP", "Salesforce", "Ansible", "Pulumi", "CloudFormation", "Helm",
    "Datadog", "Grafana", "LangChain", "LangGraph", "LlamaIndex", "MCP", "PyTorch", "TensorFlow", "MLflow", "Pinecone", "data model", "dimensional",
    "data vault", "medallion", "data mesh", "lakehouse", "data governance", "GDPR", "streaming", "ETL", "ELT", "reverse ETL", "Teradata", "Druid",
    "Snowpark", "agentic", "Claude", "Copilot", "Cursor",
]

now = datetime.now(UTC)
feeds = [*load_companies(), Himalayas(SEARCH_COUNTRIES, ""), Jobicy(), Platsbanken(), Arbeitnow()]
book, texts, raws = JobBook(), {}, {}
with make_client() as client, ThreadPoolExecutor(8) as pool:
    for feed, job in [(f, pool.submit(f.fetch, client)) for f in feeds]:
        try:
            found = [p for p in job.result() if is_wanted(p)]
        except Exception as error:
            print("BROKEN", feed.name, type(error).__name__, str(error)[:100])
            continue
        for p in found:
            made = prepare(feed, p, now)
            if book.save(made):
                texts[made.id], raws[made.id] = p.description, p
    intro = 0
    green = [f for f in feeds if f.source == "greenhouse"]
    for f in green:
        try:
            intro += bool(get_json(client, f"https://boards-api.greenhouse.io/v1/boards/{f.board}").get("content"))
        except Exception:
            pass
    print(f"greenhouse boards with a company introduction: {intro} of {len(green)}")

jobs = [j for j in book.open_jobs() if j.id in texts]
n = len(jobs)
print("JOBS", n, "COMPANIES", len({j.company for j in jobs}), Counter(j.postings[0].source for j in jobs))
print("levels", Counter(j.level for j in jobs), "workplace", Counter(j.workplace for j in jobs))
lengths = sorted(len(texts[j.id]) for j in jobs)
print("text length quartiles", statistics.quantiles(lengths, n=4), "under 600 characters:", sum(x < 600 for x in lengths))
print("salary as numbers", sum(bool(j.salary_min or j.salary_max) for j in jobs), "in USD/year", sum(bool(j.salary_usd_year) for j in jobs))
money = re.compile(r"(?:[$€£₹]|\b(?:USD|EUR|GBP|INR|AED|CAD|SEK)\b)\s?\d{2,3}(?:[,.]?\d{3}|k)\b", re.I)
print("no salary number but the text shows money", sum(not (j.salary_min or j.salary_max) and bool(money.search(texts[j.id])) for j in jobs))
print("skills per job", Counter(min(len(j.skills), 12) for j in jobs), "median", statistics.median(len(j.skills) for j in jobs))
hits = {k: [j for j in jobs if rx.search(texts[j.id])] for k, rx in RX.items()}
senior = [j for j in jobs if j.level not in ("junior", "manager", "unstated")]
remote = [j for j in jobs if j.workplace == "remote"]
india = [j for j in jobs if j.scope == "worldwide" or "IN" in j.allowed_countries]
uae = [j for j in jobs if "AE" in j.allowed_countries]
print(f"groups: senior {len(senior)}, remote {len(remote)}, open to India {len(india)}, UAE named or allowed {len(uae)}")
for k, found in sorted(hits.items(), key=lambda x: -len(x[1])):
    ids = {j.id for j in found}
    print(f"FIELD {k}: {len(found)} = {100 * len(found) / n:.0f}% | remote {100 * sum(j.id in ids for j in remote) / len(remote):.0f}% | india {100 * sum(j.id in ids for j in india) / max(1, len(india)):.0f}%")
print("TOOLS not tracked yet", [(t, c) for t, c in Counter(
    t for j in jobs for t in TOOLS if re.search(rf"(?<!\w){re.escape(t)}", texts[j.id], re.I)).most_common(60)])
print("COMPANIES by data jobs", Counter(j.company for j in jobs).most_common(15), "one job only", sum(c == 1 for c in Counter(j.company for j in jobs).values()))
random.seed(7)
for k in ("years of experience", "visa help offered", "visa help refused", "relocation help offered", "working hours or time zone", "company size", "funding", "language needed", "interview steps"):
    print("\nSAMPLE", k)
    for j in random.sample(hits[k], min(9, len(hits[k]))):
        s = next((s for s in sentences(texts[j.id]) if RX[k].search(s)), "")
        m = RX[k].search(s)
        if m:
            print("  -", shorten(s[max(0, m.start() - 70): m.end() + 70], 200))
