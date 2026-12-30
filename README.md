# Job tracker

Finds new remote senior data engineering jobs every day, says who can apply from where, and tracks your applications.
It runs entirely on GitHub, at no cost: <https://solondas96.github.io/job-tracker-agent/>

## Using it

![Today, with the best matches in coloured cards](docs/today.png)

| Screen | What it is for |
| --- | --- |
| **Today** | Jobs found since the last check, best matches first. Jobs whose country is unclear are listed apart. |
| **Browse** | Every open job. Search by company, tool or title, pick a role, or filter by country, level and salary. |
| **Tracker** | Your applications, from Saved to Offer or Rejected, with notes and follow-up dates. |
| **Sources** | Which job boards and company sites worked in the last check, and why any failed. |
| **Settings** | The country you work from, the one you plan to move to, light or dark, and your backup. |

Open a job to see who can apply and why the app thinks so, then follow it in the tracker. Changes save as you type.

| To do this | On a computer | On a phone |
| --- | --- | --- |
| Save a job | Press the bookmark | Press the bookmark, or swipe the row right |
| Search | Press `/` | Open Browse |
| Go to the next or previous job | Up and down arrow keys, or the arrows at the top | The arrows at the top |
| Close a job | `Esc` | Pull the sheet down |
| Move an application | Drag its card, or use its menu | Use its menu |
| Take back a change | Press Undo in the message that appears | The same |

![The tracker board](docs/tracker.png)
![Today, a job, Browse and the tracker on a phone, in light and dark](docs/phone.png)

The jobs in these pictures are made up.

**Your notes.** The job list is public, but your notes and settings are kept only in your browser. Clearing the browser's
data deletes them, and Safari does that by itself after 7 days without a visit, so download a backup from Settings.

**As an app.** On an iPhone, choose Share, then Add to Home Screen. In Safari on a Mac, choose File, then Add to Dock. The
installed app keeps its own notes, so download a backup in the browser first and restore it in the app.

## How it works

- **Back end** (`backend/`, Python). Every day at 7:10 AM India time, a GitHub Actions job reads Himalayas, Jobicy and
  about 160 company career sites. It keeps the wanted roles, works out which countries can apply, merges the same job seen
  on several sites, and writes one file, `data/jobs.json`. It starts from the file published the day before.
- **Front end** (`frontend/`, React). The screens read that file. They are published to GitHub Pages together.
- The two share only the file format in `backend/app/site_data.py`. The front end's types are made from it.

## Setting it up

1. In the repository, open Settings, then Pages, and set Source to **GitHub Actions**.
2. Merge to `main`, or open Actions, choose **Daily check** and press **Run workflow**.

GitHub sometimes starts a run hours late or skips it. Two backup times, 11:10 AM and 3:10 PM India time, then do the check.
They do nothing when the list was already checked in the last 8 hours.

If a daily check fails, the site keeps the last good list, GitHub sends an email, and after 36 hours the site says so.

## Changing what it looks for

| To change | Edit |
| --- | --- |
| Job titles | `backend/app/matching/roles.py` |
| Company career sites | `backend/app/companies.yaml` (the name in the address of their Greenhouse, Lever or Ashby page) |
| Countries searched on Himalayas | `SEARCH_COUNTRIES` in `backend/app/collector/run.py` |
| Colours, spacing and motion | `frontend/src/styles.css`, and `frontend/src/colors.ts` for the company colours |
| Times of the daily check | `cron` in `.github/workflows/daily.yml`, in UTC |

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

`SHOTS=/tmp/shots npm run e2e` also saves a picture of every screen, which is where the ones in `docs/` come from.

After changing `site_data.py`, run `uv run python -m app.site_data ../frontend/contract.json` and then `npm run types`.

## Terms of the job boards

Himalayas and Jobicy allow their jobs to be shown on your own site. In return, every job links back to them, the apply link
is the one they supply, and closed jobs are removed. Do not pass the list on to other job sites.
