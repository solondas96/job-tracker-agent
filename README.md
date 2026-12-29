# Job tracker

Finds new remote senior data engineering jobs every day, says who can apply from where, and tracks your applications.
It runs entirely on GitHub, at no cost: <https://solondas96.github.io/job-tracker-agent/>

## How it works

- **Back end** (`backend/`, Python). Every day at 7:10 AM India time, a GitHub Actions job reads Himalayas, Jobicy and
  about 160 company career sites. It keeps the wanted roles, works out which countries can apply, merges the same job seen
  on several sites, and writes one file, `data/jobs.json`. It starts from the file published the day before.
- **Front end** (`frontend/`, React). The screens read that file. They are published to GitHub Pages together.
- The two share only the file format in `backend/app/site_data.py`. The front end's types are made from it.

The job list is public. Your notes and settings are kept only in your browser. Download a backup from Settings.

## Setting it up

1. In the repository, open Settings, then Pages, and set Source to **GitHub Actions**.
2. Merge to `main`, or open Actions, choose **Daily check** and press **Run workflow**.

If a daily check fails, the site keeps the last good list, GitHub sends an email, and after 36 hours the site says so.

## Changing what it looks for

| To change | Edit |
| --- | --- |
| Job titles | `backend/app/matching/roles.py` |
| Company career sites | `backend/app/companies.yaml` (the name in the address of their Greenhouse, Lever or Ashby page) |
| Countries searched on Himalayas | `SEARCH_COUNTRIES` in `backend/app/collector/run.py` |
| Time of the daily check | `cron` in `.github/workflows/daily.yml`, in UTC |

Pushing a change to the sources or rules on a branch runs **Check live job feeds**, which prints what each source returns.

## Working on it

```sh
cd backend && uv sync
uv run pytest && uv run ruff check .
uv run python -m app.collector.run ../frontend/public/data/jobs.json   # real jobs, takes a few minutes

cd frontend && npm install
npm run dev      # the screens, with the file above
npm test         # unit tests
npm run e2e      # browser tests on made-up jobs
```

After changing `site_data.py`, run `uv run python -m app.site_data ../frontend/contract.json` and then `npm run types`.

## Terms of the job boards

Himalayas and Jobicy allow their jobs to be shown on your own site. In return, every job links back to them, the apply link
is the one they supply, and closed jobs are removed. Do not pass the list on to other job sites.
