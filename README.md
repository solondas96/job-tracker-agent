# Upstream

Upstream finds new data engineering jobs every day, shows which are remote, hybrid or on-site and who can apply from
where, scores each one against your CV, and tracks your applications.
It runs entirely on GitHub, at no cost: <https://solondas96.github.io/job-tracker-agent/>

## Using it

![Today, with the best matches in coloured cards](docs/today.png)

| Screen | What it is for |
| --- | --- |
| **Today** | Jobs found since the last check, best matches first. Jobs whose country is unclear are listed apart. |
| **Browse** | Every open job. Search by company, tool or title, pick a role, or filter by country, level and salary. |
| **Insights** | Interactive charts of the whole market: where the jobs are, remote or not, skills, pay and who is hiring. |
| **Tracker** | Your applications, from Saved to Offer or Rejected, with notes and follow-up dates. |
| **Sources** | How many job boards and company sites were read in the last check, how many have data jobs, and why any failed. **Ready each morning** shows on which of the last 14 days the list was ready before 8 AM in India. |
| **Settings** | The country you work from, the one you plan to move to, your CV and skills, light or dark, and your backup. |

The switch at the top right of every screen changes between light and dark, and your choice is remembered. Until you use
it, the app follows your device. **Automatic** in Settings returns to that.

### Choosing what you see

The row of buttons on Today and Browse narrows every list, and your choice is remembered.

- **All, Remote, Hybrid, On-site** says where the work is done.
- **Job type** is full-time, part-time, contract or internship.
- **Senior and up** hides junior jobs, managers and titles that state no level. **Every level** shows them.

Many employers do not state the workplace or the job type. The app reads the posting for clues and otherwise says "not
stated" instead of guessing. When you pick, for example, Hybrid, it tells you how many more jobs do not say.

| Label | Meaning |
| --- | --- |
| Open to India | You can do the job from the country in your settings, remotely or at a workplace there. |
| Worldwide | Remote, with no country limit. |
| Country unclear | The posting does not name a country. |
| Needs relocation | The job is tied to a place in another country. |
| Not open to India | Remote, but limited to other countries. |

Today and Browse start with the first two. The others are under Filters. Jobs open to the country you plan to move to are
marked as well.

### Reading the charts

![Insights, with a world map and charts](docs/insights.png)

Press a bar, a country or a colour and every other chart follows. Press several to combine them, for example India, hybrid
and Spark. **Show jobs** then opens exactly those jobs in Browse. **Open to India** limits everything to jobs you can apply for.
Every chart can also be read as a table.

- **Pay** is in US dollars a year and uses only jobs that state it, so a group needs at least 5 of them to appear.
- **Skills** are the tools and ways of working named in the postings, as a share of the jobs that name any.
- **Jobs over time** gains a point each day. It starts on the day the charts first went live.
- **My applications** is counted in your browser and never leaves it.

### Reading a job

Open a job to see what the posting states, each fact with the employer's own sentence. What it leaves out says "Not stated".

| Fact | How it is read |
| --- | --- |
| Experience | The number of years asked for. When there are several, the highest one, or the lowest when a degree changes the number. Nice-to-haves do not count. |
| Pay | As stated, and in the currencies of the two countries in your settings, at the day's exchange rates. |
| Visa and relocation help | Offered or not offered. When a posting says both, it counts as not offered. |
| Working hours | Turned into your own time when the posting names one time zone. |
| Skills | **Must have** comes from the list of requirements, **Nice to have** from optional ones, and **Also named** from the rest. |

Under Filters in Browse, limit the years asked for, or show only jobs that offer visa or relocation help. The reading is done by
fixed rules, not AI, so unusual wording can be missed. Check the original posting before you apply.

![The key facts of a job, with the sentence each one comes from](docs/job.png)

### Matching jobs to you

Open **Settings**, then **Match to you**, and choose your CV, a PDF or a Word file (.docx). The app lists the skills and the years
of experience it finds. Correct them, or tick your skills without a CV, and choose the roles and levels you want.

The CV is read inside your browser. It is not sent anywhere and not stored. Only the skills, years, roles and levels you see on that
screen are kept, with your notes.

Every job then gets a score out of 100, and "best matches" in Today and Browse means the highest score.

| Part | Points | How they are earned |
| --- | --- | --- |
| Skills asked for | 50 | The share of the must-have skills you have. When a posting lists fewer than 3 must-haves, the other tools it names count too. |
| Experience | 20 | All of them when you have the years asked for, otherwise in proportion. |
| Role and level | 20 | Half for a role you want, half for a level you want. |
| Nice-to-have skills | 10 | The share you have. |

A part the posting leaves out is not counted, and the rest is scaled up to 100. A posting that names fewer than 3 tools says "Too
little detail to match" and is listed in the middle. The score does not include where you can apply from, which has its own label.

Open a job to see where its points came from, which skills are missing, and which similar tool you already know. In **Insights**,
**Skills to learn next** shows which one more skill would lift the most jobs to 70 or more.

![The score of a job and what earned it](docs/match.png)

A CV that is a scan or a picture has no text to read. Tick your skills by hand instead.

### Reading about a company

Open a job and press the company's name. Its page adds up what its own postings say: open data jobs, workplaces, countries,
experience, pay, visa answers, tools, and how long its jobs stay up. Size and funding are shown only when a posting states them, with
the sentence. Few do, so there are links to look the company up on LinkedIn, Crunchbase and Glassdoor.

**Licensed sponsor** under UK visas means that the company has a data job in the UK and that a company of the same name is on the UK
government's [register of licensed sponsors](https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers). It does not mean that this job comes with a visa.

![A company page](docs/company.png)

### Comparing pay

**Similar jobs pay** on a job shows the middle half of what other open jobs with the same role, level and country state, in dollars a
year. It appears only when at least 5 of them state pay, and counts the top of each range.

**India or Dubai**, opened from Settings or from a job that states its pay, compares two salaries by what they leave after tax and rent
and what that buys. Leave the Dubai salary empty to see what you would need there. What you type is kept with your notes.

- Tax in India: the new regime for 2026-27, for a resident with only a salary. Provident fund is left out. The UAE has no tax on salaries.
- Prices: World Bank price levels for 2025, India 22 and the UAE 69 where the United States is 100. They are averages for whole countries.
- Rent in Dubai starts at AED 57,500 a year, the middle rent of a flat of 45 to 75 square metres in October 2026. You can change it.

These figures are in `frontend/src/data/pay.ts` and **need a check every April**, when India's tax year starts.

![What a salary leaves in India and Dubai](docs/pay.png)

### Following a job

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

**Your notes.** The job list is public, but your notes, skills and settings are not. They are kept in your browser and, once you connect it,
in a private GitHub repository that only you can open. Without that, clearing the browser's data deletes them, and Safari does so by itself
after 7 days without a visit.

To connect, open Settings, then **Your notes**, once in each browser:

1. The first time, [make a private repository](https://github.com/new?name=upstream-notes&visibility=private) called `upstream-notes`.
2. Press **Make a key on GitHub**. Under Repository access choose **Only select repositories** and that repository, then generate the token.
3. Paste the key and press **Connect**. A password manager can keep it for the next browser.

Changes are saved within a few seconds and read again whenever you come back to the app. When two devices changed the same job, the later
change wins, and GitHub keeps every earlier version of `upstream.json`. Without a connection, changes wait in the browser and Settings says so.
Upstream refuses a public repository. The key is kept in the browser and sent only to GitHub. It lasts at most a year, and you can cancel it
at any time under [your keys](https://github.com/settings/personal-access-tokens). The CV itself is never stored.

You can still download a backup file in Settings.

**As an app.** On an iPhone, choose Share, then Add to Home Screen. In Safari on a Mac, choose File, then Add to Dock. The
installed app starts empty, so connect it to your notes too.

## How it works

- **Back end** (`backend/`, Python). Every day at 7:10 AM India time, a GitHub Actions job reads the sources
  below. It keeps data engineering jobs of every level, works out the workplace, the job type and which countries can apply,
  merges the same job seen on several sites, and writes one file, `data/jobs.json`. It starts from the file published the day before.
  A second file, `data/signals.json`, remembers closed jobs for 90 days and the skills in each day's new jobs. The screens do not
  load it yet. It is there for charts of rising skills and reposted jobs, which need a few weeks of history.
- **Front end** (`frontend/`, React). The screens read that file. They are published to GitHub Pages together.
- Exchange rates come from [Frankfurter](https://frankfurter.dev), which collects those of central banks. If it cannot be read, the
  last known rates are used.
- The UK's register of visa sponsors comes from [GOV.UK](https://www.gov.uk/help/reuse-govuk-content) and contains public sector
  information licensed under the Open Government Licence v3.0. If it cannot be read, the last known answers are kept.
- The two share only the file format in `backend/app/site_data.py`. The front end's types are made from it.

### Where the jobs come from

| Source | What it covers | How often |
| --- | --- | --- |
| About 170 chosen companies | Their own career pages, listed in `backend/app/companies.yaml` | Daily |
| About 10,400 other company job boards | Every company page found on Greenhouse, Ashby, SmartRecruiters, Workable and Recruitee, listed in `backend/app/boards.txt` | Daily while they have data jobs, otherwise once a week, or every two weeks on Workable, which limits how much can be read |
| Himalayas and Jobicy | Remote jobs worldwide | Daily |
| Arbeitnow | Jobs in Europe, mostly Germany | Daily |
| Platsbanken | Sweden's public job service | Daily |

A job that one company lists several times for the same place is shown once. On the company boards found automatically,
anything posted over a year ago is left out, because forgotten boards keep old jobs up for years.

Some hiring sites stop answering after many requests. The boards missed that way keep their jobs and are read again in
the next daily check, so a new list of boards takes about a week to be read in full.

The company boards were found in [Common Crawl](https://commoncrawl.org), an open archive of the web. To look for new ones
every few months, open Actions, choose **Find company boards** and press **Run workflow**. Then download `boards` from the
finished run and replace `backend/app/boards.txt` with it.

Lever's boards are not in that archive, so they are added by hand to `backend/app/companies.yaml`. Open the board first and
check whose it is: the address `porter`, for example, belongs to a US health company and not to the Indian logistics one.

LinkedIn, Indeed and Naukri do not allow automated reading, so jobs posted only there are missing. Each site is asked for
one page at a time with a pause in between.

## Setting it up

1. In the repository, open Settings, then Pages, and set Source to **GitHub Actions**.
2. Merge to `main`, or open Actions, choose **Daily check** and press **Run workflow**.

### Starting the check on time

GitHub's own timers often start hours late, so a scheduled task in Claude starts the daily check at 7:10 AM India time. It is called
**Start Upstream's daily job check** and belongs to the Claude project where this app is built. It only does what the
**Run workflow** button does, and the check itself runs on GitHub. Pause it or change its time in the project. It writes to you only when the check did not start.

GitHub's timers, at 7:10 AM, 11:10 AM and 3:10 PM India time, stay as a backup, so the list also comes without Claude, only later. They do
nothing when the list was already checked since 6:30 AM that morning.

Publishing gets a second try when GitHub does not find the new files at once. If a daily check still fails, the site keeps the last good list, GitHub sends an email, and after 36 hours the site says so.

## Changing what it looks for

| To change | Edit |
| --- | --- |
| Job titles and levels | `backend/app/matching/roles.py` |
| How remote, hybrid, on-site and the job type are recognised | `backend/app/matching/workplace.py` |
| What postings say about a company, its size and its funding | `backend/app/matching/companies.py` |
| Years, visa, relocation, hours, languages and pay read from the text | `backend/app/matching/facts.py` |
| The skills it looks for, in postings and in a CV | `backend/app/matching/skills.py`. Then run `uv run python -m app.matching.skills ../frontend/src/data/skills.json` and add new names to `SKILL_GROUPS` in `match.ts` |
| How a job is scored, and which tools count as similar | `frontend/src/data/match.ts` |
| How skills and years are read from a CV | `frontend/src/data/cv.ts` |
| How notes are saved to the private repository, and which change wins | `frontend/src/data/sync.ts`, and `merge` in `storage.ts` |
| Company career sites read every day | `backend/app/companies.yaml` (the name in the address of their page on Greenhouse, Lever, Ashby, SmartRecruiters, Workable or Recruitee) |
| Countries searched on Himalayas | `SEARCH_COUNTRIES` in `backend/app/collector/run.py` |
| Colours, spacing and motion | `frontend/src/styles.css`, and `frontend/src/colors.ts` for the company colours |
| Time of the daily check | The scheduled task in Claude. The backup times are `cron` in `.github/workflows/daily.yml`, in UTC. The hours that count as on time are in `frontend/src/data/checks.ts` |

Pushing a change to the sources or rules on a branch runs **Check live job feeds**, which prints what each source returns.

`uv run python -m app.collector.check_facts 100` prints what was read from 100 real postings beside the sentences it came from, to
judge a change to the rules. `app.collector.check_companies` does the same for company introductions, sizes and funding.

## Working on it

```sh
cd backend && uv sync
uv run pytest && uv run ruff check .
uv run python -m app.collector.run ../frontend/public/data/jobs.json   # real jobs, add --sample 300 for a quick look

cd frontend && npm install
npm run dev      # the screens, with the file above
npm test         # unit tests
npm run e2e      # browser tests on made-up jobs
```

`SHOTS=/tmp/shots npm run e2e` also saves a picture of every screen, which is where the ones in `docs/` come from.

The browser tests use made-up jobs. To press through a running copy with real ones, for example the live site, and compare what it shows
with the job list, use `node clicktest/click.mjs <address> chromium phone /tmp/shots` in `frontend`. **Click test the live site** under Actions does
this in Chrome, Firefox and Safari, on a computer and a phone. It only looks and changes nothing on the site.

The country outlines on the map are made by `frontend/scripts/make-map.mjs` from Natural Earth, which is in the public domain.

After changing `site_data.py`, run `uv run python -m app.site_data ../frontend/contract.json` and then `npm run types`.

## Terms of the job boards

Himalayas and Jobicy allow their jobs to be shown on your own site. In return, every job links back to them, the apply link
is the one they supply, and closed jobs are removed. Arbeitnow asks for the link back too. Do not pass the list on to
other job sites.
