"""Temporary: which likely names answer on Lever, and who the unclear boards belong to."""
import re, sys
from concurrent.futures import ThreadPoolExecutor
import httpx
sys.path.insert(0, "backend")
from app.matching.roles import match_role
NAMES = """upstox groww cars24 spinny rupeek epifi fi slice sliceit niyo onecard fplabs khatabook okcredit sharechat moneyview kreditbee
quantiphi sigmoid tredence fractal tigeranalytics mathco latentview thoughtspot wingify whatfix sprinto unacademy vedantu upgrad byjus physicswallah
dreamsports dream11 mpl gameskraft games24x7 nykaa purplle lenskart firstcry bigbasket blinkit zepto zeptonow dunzo rapido olacabs ola olaelectric ather atherenergy
delhivery shadowfax xpressbees shiprocket ecomexpress blackbuck rivigo locus fareye loconav pharmeasy 1mg tata1mg practo curefit cultfit healthifyme
policybazaar acko digit godigit coverfox turtlemint insurancedekho razorpay cashfree juspay pinelabs bharatpe phonepe mobikwik payu instamojo
setu m2p m2pfintech perfios signzy hyperverge idfy lendingkart capitalfloat axio indifi kissht krazybee earlysalary fibe
browserstack postman freshworks zoho chargebee clevertap moengage webengage netcore hasura appsmith tooljet innovaccer druva icertis
uniphore yellowai haptik gupshup exotel observeai observe leadsquared darwinbox keka springworks rippling airtel jio jiosaavn hotstar
glance inmobi verse dailyhunt pocketfm kukufm pratilipi urbancompany nobroker housing magicbricks livspace homelane oyorooms oyo treebo makemytrip
goibibo ixigo cleartrip redbus yatra infoedge zomato eternal hyperpure infra-market inframarket ofbusiness zetwerk moglix udaan elasticrun
jumbotail ninjacart dehaat cropin bharatagri stellapps licious countrydelight mamaearth honasa boat boatlifestyle noise sugarcosmetics
smallcase zerodha angelone indmoney etmoney scripbox kuvera fisdom coindcx coinswitch wazirx zebpay polygon polygontechnology
jupiter jupitermoney open-money open bankopen razorpayx ideaforge skyroot agnikul gojek tokopedia grab egen thoughtworks ltimindtree nagarro
epam globallogic coforge publicissapient impetus saama gramener course5i abzooba tatadigital neu cult dream sprinklr
careem talabat noon kitopi tabby tamara postpay property-finder propertyfinder bayut dubizzle dubizzlegroup emirates etihad flydubai emaar majidalfuttaim
maf chalhoub chalhoubgroup alshaya landmarkgroup aramex fetchr swvl g42 core42 presight ai71 tii mbzuai adq mubadala adnoc e& etisalat eand du
wio wiobank mashreq fab emiratesnbd zand zandbank nymcard yallacompare souqalmal bayzat okadoc vezeeta altibbi anghami starzplay shahid mbc
huspy stake getstake baraka sarwa pyypl telr paytabs foodics salla zid jahez hungerstation mrsool nana lucidya mozn unifonic stc stcpay stcbank geidea
hala tawuniya neom redsea aldarproperties astratech botim payby floward trukker trukkerglobal cafu ekar udrive helbiz justlife instashop deliverect
kraken binance bybit okx crypto rain bitoasis m2 matrixport anchorage permutive xm dataiku yassir dabdoob opensooq""".split()
def ask(url, **p):
    try: return httpx.get(url, params=p, timeout=25, follow_redirects=True)
    except httpx.HTTPError: return None
HERE = re.compile(r"india|bengaluru|bangalore|mumbai|hyderabad|pune|chennai|gurugram|gurgaon|noida|delhi|dubai|abu dhabi|uae|emirates|riyadh|saudi|qatar|doha|kuwait|bahrain|oman", re.I)
def lever(name):
    out = []
    for host in ("api", "api.eu"):
        r = ask(f"https://{host}.lever.co/v0/postings/{name}", mode="json")
        if r is not None and r.status_code == 200 and r.json():
            jobs = r.json(); place = lambda j: (j.get("categories") or {}).get("location") or ""
            data = [(j["text"], place(j)) for j in jobs if match_role(j["text"])]
            out.append((host, name, len(jobs), sum(bool(HERE.search(place(j))) for j in jobs), len(data), data[:4], jobs[0]["text"], re.sub(r"\s+", " ", jobs[0].get("descriptionPlain") or "")[:160]))
        elif r is None or r.status_code not in (200, 404): out.append((host, name, "ERR", r and r.status_code))
    return out
with ThreadPoolExecutor(5) as pool:
    for rows in pool.map(lever, sorted(set(NAMES + ["porter", "hevo", "hevodata", "aldar", "acceldata"]))):
        for row in rows: print("L|", *row)
for n in ("navi", "multiply", "deliveroo", "leantech", "ziina", "thoughtworks"):
    for j in (ask(f"https://api.ashbyhq.com/posting-api/job-board/{n}").json().get("jobs") or [])[:4]:
        print("A|", n, j["title"], j.get("location"), re.sub(r"\s+", " ", j.get("descriptionPlain") or "")[:220])
for j in ask("https://boards-api.greenhouse.io/v1/boards/porter/jobs").json()["jobs"][:4]:
    print("G|", j.get("company_name"), j["title"], j["location"]["name"])
r = ask("https://api.smartrecruiters.com/v1/companies/swiggy/postings", q="data", limit=100).json()
print("S|", r["totalFound"], [j["name"] for j in r["content"]][:30], (r["content"] or [{}])[0].get("company"))
