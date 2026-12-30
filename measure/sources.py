"""Temporary: do Gulf and Indian employers use hiring sites we can read, and which other systems are worth adding?"""
import gzip, random, re, sys, time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import httpx
sys.path.insert(0, "backend")
from app.matching.roles import match_role
from app.matching.places import find_countries
from app.collector.sources.companies import KINDS, load_boards, load_companies
from app.collector.http import make_client
GCC = {"AE", "SA", "QA", "KW", "BH", "OM"}
P = lambda *a: print("M|", *a, flush=True)
c = make_client()
known = {f.name.lower() for f in (*load_companies(), *load_boards())}
NAMES = """careem talabat noon tabby tamara propertyfinder property-finder kitopi dubizzle bayut swvl astratech astra-tech huspy ziina foodics salla lean leantech unifonic jahez mozn lucidya ninja g42 core42 presight inception
hala sary nana trukker fetchr anghami deliveroo yallacompare washmen baraka sarwa stashaway wio wiobank zand mashreq emiratesnbd adcb fab majidalfuttaim chalhoub alshaya aldar emaar etihad flydubai emirates adnoc mubadala tii multiply calo pure-harvest
rain bitoasis geidea hyperpay moyasar tap tappayments thndr qoyod zid floward gathern cartlow okadoc vezeeta altibbi redbox lucid neom qiddiya elm stc solutions
flipkart phonepe swiggy zomato zepto blinkit razorpay cred meesho groww zerodha dream11 dreamsports sharechat ola olaelectric rapido urbancompany nykaa lenskart delhivery postman browserstack freshworks zoho chargebee hasura innovaccer
fractal tigeranalytics tiger-analytics musigma latentview thoughtworks publicissapient epam globallogic nagarro persistent ltimindtree mphasis zensar hexaware quantiphi sigmoid hevo hevodata acceldata unacademy upgrad cars24 spinny licious porter shiprocket pharmeasy policybazaar paytm jupiter slice navi kreditbee khatabook moengage clevertap whatfix darwinbox tekion mpl games24x7 inmobi glance""".split()
URL = {"greenhouse": "https://boards-api.greenhouse.io/v1/boards/{}/jobs", "lever": "https://api.lever.co/v0/postings/{}?mode=json", "ashby": "https://api.ashbyhq.com/posting-api/job-board/{}", "smartrecruiters": "https://api.smartrecruiters.com/v1/companies/{}/postings?limit=100&q=data"}
def items(kind, d):
    if kind == "greenhouse": return [(j["title"], (j.get("location") or {}).get("name") or "") for j in d["jobs"]]
    if kind == "lever": return [(j["text"], "; ".join((j.get("categories") or {}).get("allLocations") or [])) for j in d]
    if kind == "ashby": return [(j["title"], j.get("location") or "") for j in d["jobs"]]
    return [(j["name"], str((j.get("location") or {}).get("city")) + ", " + str((j.get("location") or {}).get("country")).upper().replace("AE", "UAE").replace("IN", "India").replace("SA", "KSA")) for j in d["content"]]
def tryone(kind):
    out = []
    for n in dict.fromkeys(NAMES):
        try:
            r = c.get(URL[kind].format(n)); time.sleep(.12)
            if r.status_code == 200 and (js := items(kind, r.json())):
                hit = [j for j in js if match_role(j[0])]
                out.append((n, f"{kind}:{n}" in known, len(js), sum(bool((GCC | {"IN"}) & find_countries(j[1])) for j in js), hit[:4]))
        except Exception as e: out.append((n, type(e).__name__))
    return kind, out
with ThreadPoolExecutor(4) as pool:
    for kind, out in pool.map(tryone, URL):
        P(kind, "boards found", len(out), "not read today", sum(len(x) == 5 and not x[1] for x in out))
        for x in out:
            if len(x) == 5 and not x[1]: P("  ", *x)
IDX = "https://data.commoncrawl.org/cc-index/collections"
PRE = {"keka": "com,keka,", "freshteam": "com,freshteam,", "bamboohr": "com,bamboohr,", "teamtailor": "com,teamtailor,", "personio": "de,personio,jobs,"}
crawl = c.get("https://index.commoncrawl.org/collinfo.json").json()[0]["id"]
blocks = defaultdict(list); before = None
with c.stream("GET", f"{IDX}/{crawl}/indexes/cluster.idx", timeout=180) as r:
    for line in r.iter_lines():
        key, f, s, l, *_ = line.split("\t"); b = (f, int(s), int(l))
        for k, p in PRE.items():
            if (before and before[0] < p <= key): blocks[k].append(before[1])
            if key.startswith(p): blocks[k].append(b)
        before = (key, b)
hosts = {}
for k, bs in blocks.items():
    h = set()
    for f, s, l in dict.fromkeys(bs):
        for line in gzip.decompress(c.get(f"{IDX}/{crawl}/indexes/{f}", headers={"Range": f"bytes={s}-{s+l-1}"}).content).decode("utf8", "replace").splitlines():
            if line.startswith(PRE[k]) and (m := re.search(r'"url": "https?://([^/"]+)', line)): h.add(m[1])
    hosts[k] = sorted(h)
def read(k, h):
    try:
        if k == "bamboohr":
            r = c.get(f"https://{h}/careers/list"); js = [(j.get("jobOpeningName") or "", str(j.get("location")) + str(j.get("atsLocation"))) for j in r.json().get("result", [])] if r.status_code == 200 else []
        elif k == "personio":
            r = c.get(f"https://{h}/xml"); js = [(re.sub(r"<!\[CDATA\[|\]\]>", "", a), b) for a, b in zip(re.findall(r"<name>(.*?)</name>", r.text), re.findall(r"<office>(.*?)</office>", r.text))]
        elif k == "teamtailor":
            r = c.get(f"https://{h}/jobs.rss"); js = [(re.sub(r"<!\[CDATA\[|\]\]>", "", t), x) for x in r.text.split("<item>")[1:] for t in re.findall(r"<title>(.*?)</title>", x)[:1]]
        else:
            r = c.get(f"https://{h}/" + ("careers" if k == "keka" else "jobs")); js = [(t, r.text[:0]) for t in re.findall(r"(?i)[\w ,/&-]{0,20}data (?:engineer|architect)[\w ]{0,15}", r.text)]
        time.sleep(.2); return r.status_code, len(js), [(h.split(".")[0], t) for t, _ in js if match_role(t)], sum(bool((GCC | {"IN"}) & find_countries(p)) for _, p in js)
    except Exception as e: return type(e).__name__, 0, [], 0
def batch(k):
    hs = random.Random(4).sample(hosts[k], min(150, len(hosts[k])))
    with ThreadPoolExecutor(3) as pool: return k, len(hs), list(pool.map(lambda h: read(k, h), hs))
with ThreadPoolExecutor(5) as pool:
    for k, n, res in pool.map(batch, PRE):
        P(k, "sites", len(hosts[k]), "sample", n, Counter(r[0] for r in res).most_common(4), "jobs", sum(r[1] for r in res), "data jobs", sum(len(r[2]) for r in res), "India or Gulf jobs of any kind", sum(r[3] for r in res), [x for r in res for x in r[2]][:12])
