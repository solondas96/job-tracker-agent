import sys, time, collections, httpx
names = open("tools/sample.txt").read().split()
host, pace = sys.argv[1], float(sys.argv[2])
URL = {"widget": "https://apply.workable.com/api/v1/widget/accounts/{}?details=true", "www": "https://www.workable.com/api/accounts/{}?details=true"}[host]
names = names[int(sys.argv[3]):]
c = httpx.Client(timeout=20, follow_redirects=True, headers={"User-Agent": "job-tracker-agent/1.0"})
seen = collections.Counter(); began = time.monotonic(); first = None
for i, n in enumerate(names):
    t = time.monotonic()
    if t - began > 840: break
    r = c.get(URL.format(n)); seen[r.status_code] += 1
    if r.status_code == 429 and first is None:
        first = (i, round(t - began), {k: v for k, v in r.headers.items() if "retry" in k or "limit" in k}, str(r.url)[:60])
    time.sleep(max(0, pace - (time.monotonic() - t)))
print(host, pace, dict(seen), "seconds", round(time.monotonic() - began), "first refusal", first, str(r.url)[:50])
