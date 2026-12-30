"""Temporary: would public records say more about visas and pay than the postings do?"""
import re, sys, zipfile, io, tempfile, statistics as st
from collections import Counter, defaultdict
import httpx
P = lambda *a: print("M|", *a, flush=True)
c = httpx.Client(timeout=120, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0 (compatible; job-tracker-agent/1.0)"})
jobs = c.get("https://solondas96.github.io/job-tracker-agent/data/jobs.json").json()["jobs"]
END = r"\b(inc|incorporated|llc|ltd|limited|corp|corporation|co|company|plc|lp|b\.?v|n\.?v|gmbh|group|holdings?|usa|us|the)\b"
norm = lambda s: re.sub(r"\W", "", re.sub(END, "", s.lower().replace(".", "")))
us = {norm(j["company"]) for j in jobs if "US" in j["allowed_countries"]}; nl = {norm(j["company"]) for j in jobs if j["allowed_countries"] == ["NL"]}
r = c.get("https://www.dol.gov/agencies/eta/foreign-labor/performance"); links = re.findall(r'href="([^"]*LCA_Disc[^"]*\.xlsx)"', r.text)
P("dol page", r.status_code, links[:6])
for l in links[:1]:
    u = l if l.startswith("http") else "https://www.dol.gov" + l
    with tempfile.TemporaryFile() as f:
        with c.stream("GET", u) as s:
            P("file", s.status_code, s.headers.get("content-length"))
            for b in s.iter_bytes(): f.write(b)
        import openpyxl
        ws = openpyxl.load_workbook(f, read_only=True).worksheets[0]; rows = ws.iter_rows(values_only=True); head = [str(x) for x in next(rows)]
        i = {k: head.index(k) for k in ("EMPLOYER_NAME", "JOB_TITLE", "WAGE_RATE_OF_PAY_FROM", "WAGE_UNIT_OF_PAY", "CASE_STATUS")}
        emp = Counter(); data = Counter(); n = 0
        for row in rows:
            n += 1
            if not str(row[i["CASE_STATUS"]]).startswith("Certified"): continue
            e = norm(str(row[i["EMPLOYER_NAME"]])); emp[e] += 1
            if re.search(r"data (engineer|architect)", str(row[i["JOB_TITLE"]]), re.I): data[e] += 1
        P("rows", n, "employers", len(emp), "data job applications", sum(data.values()))
        uj = [j for j in jobs if "US" in j["allowed_countries"]]
        P("US jobs", len(uj), "employer has sponsored", sum(emp[norm(j["company"])] > 0 for j in uj), "for a data job", sum(data[norm(j["company"])] > 0 for j in uj), "posting itself says", Counter(j["visa"] for j in uj))
r = c.get("https://ind.nl/en/public-register-recognised-sponsors/public-register-regular-labour-and-highly-skilled-migrants"); names = {norm(re.sub(r"<[^>]+>", "", x)) for x in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", r.text, re.S)}
P("ind", r.status_code, len(names), "NL companies", len(nl), "on register", len(nl & names))
