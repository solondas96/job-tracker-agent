// Clicks through a running copy of the app with real data and reports what does not hold.
//   node clicktest/click.mjs <address> <chromium|webkit|firefox> <desktop|phone> [folder for screenshots]
import { mkdirSync, writeFileSync } from 'node:fs'
import * as pw from '@playwright/test'

const [BASE, ENGINE = 'chromium', SIZE = 'desktop', SHOTS = 'shots'] = process.argv.slice(2)
const phone = SIZE === 'phone'
const tag = `${ENGINE}-${SIZE}`
mkdirSync(SHOTS, { recursive: true })
const device = phone
  ? pw.devices[ENGINE === 'webkit' ? 'iPhone 15' : 'Pixel 7']
  : { viewport: { width: 1280, height: 860 } }
const browser = await pw[ENGINE].launch({ executablePath: (ENGINE === 'chromium' && process.env.CHROMIUM_PATH) || undefined })
const context = await browser.newContext({ ...device, baseURL: BASE, timezoneId: 'Asia/Bangkok', locale: 'en-GB', acceptDownloads: true })
const page = await context.newPage()
page.setDefaultTimeout(12_000)

let step = 'start'
const only = process.env.ONLY && new RegExp(process.env.ONLY)
const results = []
const noise = []
page.on('pageerror', (e) => noise.push(`${step}: PAGE ERROR ${e.message}`))
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/status of 404/.test(m.text())) noise.push(`${step}: console ${m.type()} ${m.text().slice(0, 200)}`) })
page.on('requestfailed', (r) => noise.push(`${step}: failed ${r.url().slice(0, 150)} ${r.failure()?.errorText}`))
// GitHub Pages answers every address but the first with its 404 page, which is the app. That is expected.
page.on('response', (r) => { if (r.status() >= 400 && !(r.status() === 404 && r.request().isNavigationRequest())) noise.push(`${step}: HTTP ${r.status()} ${r.url().slice(0, 150)}`) })
page.on('dialog', (d) => d.accept())

const shoot = async (name) => { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/${tag}-${name}.jpg`, type: 'jpeg', quality: 55, scale: 'css' }) }
const check = (ok, what) => { if (!ok) throw new Error(what) }
const equal = (got, want, what) => check(String(got) === String(want), `${what}: shows ${got}, expected ${want}`)
// A phone zooms out to fit a page that is too wide, and window.innerWidth grows with it. So compare with the real screen.
const wider = async () => (await page.evaluate(() => document.documentElement.scrollWidth)) - page.viewportSize().width
async function test(name, run) {
  if (only && !only.test(name)) return
  step = name
  const began = Date.now()
  try {
    const note = await run()
    const extra = await wider()
    check(extra <= 0, `the page scrolls sideways by ${extra}px`)
    results.push({ name, ok: true, note })
  } catch (error) {
    results.push({ name, ok: false, note: error.message.split('\n').slice(0, 6).join(' | ') })
    await shoot(`FAIL-${name.replace(/\W+/g, '-').slice(0, 50)}`).catch(() => {})
  }
  const r = results.at(-1)
  console.log(`${r.ok ? 'ok  ' : 'FAIL'} [${tag}] ${name}${r.note ? `: ${r.note}` : ''} (${Date.now() - began} ms)`)
}
const go = async (path) => { await page.goto(path); await page.getByRole('heading', { level: 1 }).first().waitFor() }
const button = (name, exact = true) => page.getByRole('button', { name, exact })
const number = async (locator) => Number((await locator.innerText()).replace(/[^\d]/g, ''))
const total = async () => { await page.waitForTimeout(350); return number(page.locator('.section-head h2[role=status]')) }
const until = async (get, want, what) => { let got; for (let i = 0; i < 30; i++) { got = await get(); if (String(got) === String(want)) return; await page.waitForTimeout(100) } equal(got, want, what) }
const h1 = () => page.getByRole('heading', { level: 1 }).first().innerText()
const drawer = () => page.getByRole('dialog', { name: 'Job' })
const closeJob = async () => { await drawer().getByRole('button', { name: 'Close' }).click(); await drawer().waitFor({ state: 'detached' }) }

// The same data the page reads, to work the answers out separately.
const data = await (await page.request.get('data/jobs.json')).json()
const jobs = data.jobs
const SENIOR = ['senior', 'lead', 'staff', 'principal', 'architect']
const label = (j, c = 'IN') => j.excluded_countries.includes(c) ? 'not_open' : j.scope !== 'restricted' ? j.scope : j.allowed_countries.includes(c) ? 'open' : j.workplace === 'remote' ? 'not_open' : 'relocate'
const mine = (j, c) => ['open', 'worldwide'].includes(label(j, c))
const senior = (j) => SENIOR.includes(j.level)
const usual = jobs.filter((j) => mine(j) && senior(j))
console.log(`DATA jobs=${jobs.length} open-to-India=${jobs.filter((j) => mine(j)).length} senior=${usual.length} checked=${data.runs[0].started_at} history=${data.history?.length} companies=${data.companies?.length} rates=${JSON.stringify(data.rates)} bytes=${JSON.stringify(data).length}`)

{
  const same = new Map(); for (const j of jobs) { const k = `${j.company} | ${j.title}`; same.set(k, [...(same.get(k) ?? []), j]) }
  const usualSame = new Map(); for (const j of usual) { const k = `${j.company} | ${j.title}`; usualSame.set(k, (usualSame.get(k) ?? 0) + 1) }
  const top = (m, size) => [...m].map(([k, v]) => [k, size(v)]).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1])
  const all = top(same, (v) => v.length), own = top(usualSame, (v) => v)
  console.log(`DATA same company and title: ${all.reduce((n, [, c]) => n + c - 1, 0)} repeats among all, ${own.reduce((n, [, c]) => n + c - 1, 0)} among ${usual.length} usual: ${own.slice(0, 6).map(([k, n]) => `${k} x${n}`).join('; ')}`)
  const old = (j) => (Date.now() - Date.parse(j.posted_at ?? j.first_seen_at)) / 864e5
  console.log(`DATA usual jobs older than 30, 90, 180, 365 days: ${[30, 90, 180, 365].map((d) => usual.filter((j) => old(j) > d).length)}; no pay stated ${jobs.filter((j) => !(j.salary_min || j.salary_max || j.salary_text)).length}`)
  const says = (w) => usual.filter((j) => `${j.title} ${j.company} ${j.skills.join(' ')} ${j.location_text}`.toLowerCase().includes(w))
  for (const [a, b] of [['bangalore', 'bengaluru'], ['gurgaon', 'gurugram'], ['bombay', 'mumbai']]) console.log(`DATA ${a} ${says(a).length}, ${b} ${says(b).length}, either ${new Set([...says(a), ...says(b)]).size}`)
}
if (ENGINE === 'chromium' && !phone) await test('Apply links still lead somewhere (40 of them)', async () => {
  const pick = Array.from({ length: 40 }, (_, i) => usual[Math.floor((i * usual.length) / 40)]).filter(Boolean); const dead = [], other = []
  await Promise.all(pick.map(async (j) => { const r = await fetch(j.apply_url, { redirect: 'follow', signal: AbortSignal.timeout(15_000) }).catch((e) => ({ status: e.name })); if ([404, 410].includes(r.status)) dead.push(j.apply_url); else if (r.status !== 200) other.push(`${r.status} ${new URL(j.apply_url).host}`) }))
  check(!dead.length, `${dead.length} gone: ${dead.slice(0, 5).join(', ')}`); return `none gone; not a plain yes: ${other.join(', ') || 'none'}`
})
await test('Today opens', async () => {
  const began = Date.now(); await go(''); const ms = Date.now() - began
  equal(await h1(), 'Today', 'title'); await shoot('today')
  return `${ms} ms to first screen; ${await page.locator('.lead').innerText()}`
})
await test('Today: every workplace, type and level choice', async () => {
  const seen = []
  for (const name of ['Remote', 'Hybrid', 'On-site', 'All']) {
    await page.getByRole('group', { name: 'Workplace' }).getByRole('button', { name, exact: true }).click()
    seen.push(`${name} ${await page.locator('.section-head .count').first().innerText()}`)
  }
  for (const type of ['full_time', 'part_time', 'contract', 'internship', 'unstated', 'all']) await page.getByLabel('Job type').selectOption(type)
  await page.getByLabel('Level').selectOption('all'); seen.push(`every level ${await page.locator('.section-head .count').first().innerText()}`)
  await page.getByLabel('Level').selectOption('senior')
  await page.getByRole('button', { name: /^Country unclear/ }).click(); await page.waitForTimeout(200)
  await page.getByRole('button', { name: /^Open to you/ }).click()
  return seen.join(', ')
})
await test('Today: arrows on the Best matches shelf', async () => {
  const forward = button('Forward in Best matches'), back = button('Back in Best matches')
  if (!(await forward.isVisible())) return 'no arrows at this size'
  const row = page.locator('.shelf-row'); check(await back.isDisabled(), 'Back is enabled at the start')
  await forward.click(); await page.waitForTimeout(900)
  check(await row.evaluate((e) => e.scrollLeft) > 100, 'Forward did not scroll'); await back.click(); await page.waitForTimeout(900)
  check(await row.evaluate((e) => e.scrollLeft) < 20, 'Back did not return')
})
await test('Today: a card on the shelf opens its job, and Close returns', async () => {
  const link = page.locator('.shelf .card h3 a').first(); const title = await link.innerText()
  await link.click(); await drawer().waitFor(); equal(await drawer().getByRole('heading', { level: 1 }).innerText(), title, 'job title')
  await shoot('job'); await closeJob(); equal(await h1(), 'Today', 'after closing')
})
await test('Today: banner to Insights and to Match', async () => {
  await page.getByRole('link', { name: 'This week in data engineering' }).click(); await page.waitForURL(/insights/)
  await page.goBack(); await page.getByRole('link', { name: 'See how well each job fits you' }).click(); await page.waitForURL(/match/); await page.goBack()
})
await test('Menu: every item', async () => {
  const names = phone ? ['Browse', 'Insights', 'Tracker', 'Settings', 'Today'] : ['Browse', 'Insights', 'Tracker', 'Sources', 'Settings', 'Today']
  for (const name of names) {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: new RegExp(`^${name}`) }).click()
    await page.waitForFunction((n) => document.querySelector('nav a[aria-current=page]')?.textContent.startsWith(n), name)
    await page.getByRole('heading', { level: 1 }).first().waitFor()
  }
})

await test('Browse: the count is right', async () => { await go('jobs'); equal(await total(), usual.length, 'jobs'); await shoot('browse') })
await test('Browse: roles, one by one and together', async () => {
  const roles = page.getByRole('group', { name: 'Role' }).getByRole('button')
  const keys = ['data_engineer', 'data_architect', 'data_platform', 'ai_data', 'analytics_engineer']
  for (const [i, key] of keys.entries()) {
    const want = usual.filter((j) => j.role === key).length
    equal(await number(roles.nth(i).locator('.count')), want, `${key} on the button`)
    await roles.nth(i).click(); equal(await total(), want, key); await roles.nth(i).click()
  }
  await roles.nth(1).click(); await roles.nth(2).click()
  equal(await total(), usual.filter((j) => ['data_architect', 'data_platform'].includes(j.role)).length, 'two roles')
  await button('Clear all filters').click(); equal(await total(), usual.length, 'after clearing')
})
await test('Browse: search', async () => {
  const text = (j) => `${j.title} ${j.company} ${j.skills.join(' ')} ${j.location_text}`.toLowerCase()
  const seen = []
  for (const words of ['snowflake', 'spark aws', 'bangalore', 'bengaluru', 'data engineer', 'C++', 'zzzzz', '  Databricks ', '%&?#']) {
    await page.getByLabel('Search').fill(words)
    const want = usual.filter((j) => words.toLowerCase().split(/\s+/).filter(Boolean).every((w) => text(j).includes(w))).length
    equal(await total(), want, `"${words}"`); seen.push(`${words.trim()} ${want}`)
  }
  await button('Show all jobs').click(); equal(await total(), jobs.filter((j) => mine(j)).length, 'Show all jobs')
  await page.getByLabel('Level').selectOption('senior')
  return seen.join(', ')
})
await test('Browse: typing a search key by key keeps every letter', async () => {
  await page.getByLabel('Search').pressSequentially('snowflake', { delay: 60 }); await page.waitForTimeout(500)
  equal(await page.getByLabel('Search').inputValue(), 'snowflake', 'the box'); await page.getByLabel('Search').fill(''); equal(await total(), usual.length, 'jobs')
})
await test('Browse: every filter', async () => {
  const open = () => page.getByRole('button', { name: /^Filters/ }).click()
  await open(); const sheet = page.getByRole('dialog', { name: 'Filters' }); await sheet.waitFor(); await shoot('filters')
  const shown = async () => { await page.waitForTimeout(150); return number(sheet.getByRole('button', { name: /^Show / })) }
  const reset = () => sheet.getByRole('button', { name: 'Reset' }).click()
  const tick = (name) => sheet.locator('label.check', { hasText: name }).first().click()
  for (const [name, key] of [['Open to India', 'open'], ['Worldwide', 'worldwide'], ['Country unclear', 'unclear'], ['Needs relocation', 'relocate'], ['Not open to India', 'not_open']]) {
    await sheet.getByRole('checkbox', { name, exact: true }).click(); equal(await shown(), jobs.filter((j) => senior(j) && label(j) === key).length, name); await reset()
  }
  await sheet.getByRole('checkbox', { name: 'Also United Arab Emirates' }).click(); equal(await shown(), usual.filter((j) => mine(j, 'AE')).length, 'Also UAE'); await reset()
  for (const [name, key] of [['Junior', 'junior'], ['Senior', 'senior'], ['Lead', 'lead'], ['Staff', 'staff'], ['Principal', 'principal'], ['Architect', 'architect'], ['Manager', 'manager'], ['Level not stated', 'unstated']]) {
    await sheet.getByRole('checkbox', { name, exact: true }).click(); equal(await shown(), jobs.filter((j) => mine(j) && j.level === key).length, name); await reset()
  }
  for (const y of [3, 5, 7, 10]) { await sheet.getByLabel('Asks for at most').selectOption(String(y)); equal(await shown(), usual.filter((j) => (j.years ?? 0) <= y).length, `${y} years`) }
  await reset()
  await tick('Offers visa help'); equal(await shown(), usual.filter((j) => j.visa === 'offered').length, 'visa'); await reset()
  await tick('Offers relocation help'); equal(await shown(), usual.filter((j) => j.relocation === 'offered').length, 'relocation'); await reset()
  await tick('Shows a salary'); equal(await shown(), usual.filter((j) => j.salary_min || j.salary_max || j.salary_text).length, 'salary'); await reset()
  for (const k of [30, 100, 200]) { await sheet.getByLabel('At least, a year').selectOption(String(k * 1000)); equal(await shown(), usual.filter((j) => (j.salary_usd_year ?? 0) >= k * 1000).length, `USD ${k}k`) }
  await reset()
  const options = await sheet.getByLabel('Found on').locator('option').allInnerTexts(); const seen = []
  for (const o of options.slice(1)) { await sheet.getByLabel('Found on').selectOption({ label: o }); seen.push(`${o} ${await shown()}`) }
  await reset(); await sheet.getByRole('button', { name: 'Done' }).click(); await sheet.waitFor({ state: 'detached' }); equal(await total(), usual.length, 'after Done')
  return seen.join(', ')
})
await test('Browse: newest first is in order', async () => {
  await button('Newest').click(); await page.waitForTimeout(300)
  const days = (await page.locator('li.job .when').allInnerTexts()).map((t) => t.split(/\s*\d+% match/)[0])
  const age = (t) => /today|new/i.test(t) ? 0 : /yesterday/i.test(t) ? 1 : Number(t.match(/\d+/)?.[0]) * (/month/.test(t) ? 30 : 1)
  const ages = days.map(age); check(ages.every((a, i) => !i || a >= ages[i - 1]), `out of order: ${days.slice(0, 12).join(', ')}`)
  await button('Best match').click()
})
await test('Browse: scrolling loads more jobs', async () => {
  const before = await page.locator('li.job').count()
  for (let i = 0; i < 6; i++) { await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(250) }
  const after = await page.locator('li.job').count(); check(after > before, `still ${after}`); await shoot('browse-far-down')
  const link = page.locator('li.job h3 a').nth(after - 5); const title = await link.innerText(); await link.scrollIntoViewIfNeeded()
  const at = await page.evaluate(() => scrollY); await link.click(); await drawer().waitFor()
  equal(await drawer().getByRole('heading', { level: 1 }).innerText(), title, 'job'); await closeJob()
  const now = await page.evaluate(() => scrollY); check(Math.abs(now - at) < 300, `the list jumped from ${Math.round(at)} to ${Math.round(now)}`)
  return `${before} then ${after}`
})
await test('A job: next, previous, reload, Back', async () => {
  await go('jobs'); await page.locator('li.job h3 a').first().click(); await drawer().waitFor()
  const url = () => page.url().split('/').pop(); const first = url()
  for (let i = 0; i < 5; i++) { const was = url(); await drawer().getByRole('button', { name: 'Next job' }).click(); await page.waitForFunction((w) => !location.href.endsWith(w), was); await page.waitForTimeout(100) }
  for (let i = 0; i < 5; i++) { const was = url(); await drawer().getByRole('button', { name: 'Previous job' }).click(); await page.waitForFunction((w) => !location.href.endsWith(w), was); await page.waitForTimeout(100) }
  equal(url(), first, 'five on and five back'); await page.reload(); await page.getByRole('heading', { level: 1 }).first().waitFor(); await page.goBack(); await page.waitForTimeout(500)
  check(new URL(page.url()).pathname.endsWith('/jobs'), `Back went to ${page.url()}`)
})
await test('A job: address opened directly', async () => {
  const j = usual[0]; await go(`jobs/${j.id}`); equal(await page.locator('.detail h1').innerText(), j.title, 'title'); await shoot('job-page')
  equal(await page.getByRole('link', { name: /Read and apply/ }).getAttribute('href'), j.apply_url, 'apply link')
})
await test('A job: 25 different jobs show all their parts', async () => {
  const pick = Array.from({ length: 25 }, (_, i) => jobs[Math.floor((i * jobs.length) / 25)]); const odd = []
  for (const j of pick) {
    await go(`jobs/${j.id}`)
    const text = await page.locator('.detail').innerText()
    for (const bad of ['undefined', 'NaN', 'null', '[object', '&amp;', '&#', '<br', '<p', '�']) if (text.includes(bad)) odd.push(`${j.id} "${j.title}": contains ${bad}`)
    if (await wider() > 0) odd.push(`${j.id} "${j.title}": wider than the screen`)
  }
  check(!odd.length, odd.join('; '))
})

const track = async (n) => { const save = page.locator('li.job button.save').nth(n); const name = (await save.getAttribute('aria-label')).slice(5); await save.click(); return name }
await test('Tracker: save three jobs, take one back', async () => {
  await go('jobs'); await track(0); await track(1); await track(2)
  equal(await page.locator('nav a', { hasText: 'Tracker' }).locator('.count').innerText(), 3, 'count in the menu')
  await page.locator('li.job button.save').nth(2).click()
  equal(await page.locator('nav a', { hasText: 'Tracker' }).locator('.count').innerText(), 2, 'after removing one')
})
await test('Tracker: every status, dates and notes on a job', async () => {
  await page.locator('li.job h3 a').first().click(); await drawer().waitFor()
  for (const s of ['Saved', 'Interviewing', 'Offer', 'Rejected', 'Applied']) { await drawer().getByRole('button', { name: s, exact: true }).click(); equal(await drawer().getByRole('button', { name: s, exact: true }).getAttribute('aria-pressed'), true, s) }
  check(await drawer().getByLabel('Applied on').inputValue(), 'Applied on is empty')
  await drawer().getByLabel('Follow up on').fill('2027-01-01'); await drawer().getByLabel('Notes').pressSequentially('Click test note', { delay: 30 })
  equal(await drawer().getByLabel('Notes').inputValue(), 'Click test note', 'notes'); await shoot('job-tracked'); await closeJob()
  await page.locator('.follow-up').waitFor(); await shoot('follow-up-bar')
})
await test('Tracker: board, menu, undo, reload', async () => {
  await page.locator('nav a', { hasText: 'Tracker' }).click(); await page.getByRole('heading', { name: 'Applied 1' }).waitFor(); await shoot('tracker')
  await page.locator('.column.applied select').selectOption('offer'); await page.getByRole('heading', { name: 'Offer 1' }).waitFor()
  await button('Undo').click(); await page.getByRole('heading', { name: 'Applied 1' }).waitFor()
  await page.reload(); await page.getByText('Click test note').first().waitFor()
})
if (!phone) await test('Tracker: drag a card', async () => {
  await page.locator('.column.saved .tracked').dragTo(page.locator('.column.interviewing')); await page.getByRole('heading', { name: 'Interviewing 1' }).waitFor()
})
await test('The follow-up bar opens its job', async () => { await page.locator('.follow-up a').click(); await drawer().waitFor(); await closeJob() })

await test('Insights: numbers agree with the job list', async () => {
  await go('insights'); await page.locator('.map svg').waitFor(); await shoot('insights')
  equal(await number(page.locator('.tile dd').first()), jobs.length, 'open jobs')
  const stated = jobs.filter((j) => j.workplace !== 'unstated'); equal((await page.locator('.tile', { hasText: 'Remote' }).locator('dd').innerText()).split('%')[0], Math.round(100 * stated.filter((j) => j.workplace === 'remote').length / stated.length), 'remote share')
  for (const card of await page.locator('.chart').all()) { await card.scrollIntoViewIfNeeded(); await page.waitForTimeout(120) }
  await page.screenshot({ path: `${SHOTS}/${tag}-insights-full.jpg`, type: 'jpeg', quality: 50, scale: 'css', fullPage: true })
  return (await page.locator('.tiles').innerText()).replace(/\n+/g, ' ')
})
await test('Insights: every table and every switch', async () => {
  const tables = page.getByRole('button', { name: /as a table$/ }); const n = await tables.count(); const empty = []
  for (let i = 0; i < n; i++) { await tables.nth(i).click(); if (!(await page.locator('.table-box tbody tr').count())) empty.push(await tables.nth(i).getAttribute('aria-label')); await tables.nth(i).click() }
  for (const name of ['By country', 'By level', 'By role', 'Posted this week', 'All open']) { const b = button(name); for (let i = 0; i < await b.count(); i++) await b.nth(i).click() }
  return `${n} tables, empty: ${empty.join() || 'none'}`
})
await test('Insights: press one of each, and Show jobs agrees with Browse', async () => {
  const seen = []
  for (const [region, part] of [['Where the jobs are', 'country'], ['Skills in demand', 'skill'], ['Companies hiring most', 'company'], ['Kinds of role', 'role'], ['What they pay', 'level'], ['Remote, hybrid or on-site', 'workplace']]) {
    for (const own of [false, true]) {
      await go(own ? 'insights?mine=1' : 'insights')
      const area = page.getByRole('region', { name: region, exact: true })
      const b = area.locator(part === 'workplace' ? '.mix-bar.tall button' : 'li button').first(); if (!(await b.count())) { seen.push(`${part} has nothing to press`); continue } await b.scrollIntoViewIfNeeded(); await b.click(); await page.waitForTimeout(300)
      const go1 = page.getByRole('link', { name: /^Show [\d,]+ jobs?$/ }); const want = await number(go1); await go1.click(); await page.waitForURL(/jobs\?/)
      const got = await total(); equal(got, want, `${region}${own ? ', open to India' : ''}`); seen.push(`${part}${own ? '/India' : ''} ${got}`)
    }
  }
  return seen.join(', ')
})
await test('Insights: four choices together, chips and Clear', async () => {
  await go('insights?country=IN&workplace=hybrid&skills=Python&skills=SQL')
  const want = jobs.filter((j) => j.scope === 'restricted' && j.allowed_countries.includes('IN') && j.workplace === 'hybrid' && ['Python', 'SQL'].every((s) => j.skills.includes(s))).length
  equal(await number(page.getByRole('link', { name: /^Show [\d,]+ jobs?$/ })), want, 'jobs'); await shoot('insights-picked')
  await button('Remove Python').click(); await button('Clear').click(); await until(() => number(page.locator('.tile dd').first()), jobs.length, 'after Clear')
})
await test('Insights: a country on the map', async () => {
  await go('insights'); const svg = page.locator('.map svg'); await svg.waitFor(); await svg.scrollIntoViewIfNeeded()
  // The country with the largest area on the map among those with jobs, pressed where a finger or mouse would.
  const at = await svg.evaluate((e) => { const list = [...e.querySelectorAll('path.land:not(.s0)')].map((x) => ({ x, r: x.getBoundingClientRect() })).sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height)
    for (const { x, r } of list) for (const [u, v] of [[.5, .5], [.5, .7], [.4, .6], [.6, .6], [.5, .3]]) { const px = r.left + r.width * u, py = r.top + r.height * v; if (document.elementFromPoint(px, py) === x) return { px, py } } return null })
  check(at, 'no country with jobs can be pressed'); await page.mouse.click(at.px, at.py); await page.waitForTimeout(400)
  const chips = await page.locator('.insight-bar .chip').allInnerTexts(); check(chips.length === 1, `pressing a country picked ${JSON.stringify(chips)}`); return chips.join()
})
await test('Insights: jobs over time', async () => { const r = page.getByRole('region', { name: 'Jobs over time' }); await r.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await shoot('insights-time'); return (await r.innerText()).replace(/\n+/g, ' ') })

await test('Match: pick roles, levels, skills and years', async () => {
  await go('match'); for (const s of ['Python', 'SQL', 'Airflow', 'Snowflake', 'AWS', 'dbt', 'Spark']) await button(s).click()
  await page.getByLabel('Years in data work').fill('9'); await button('Data architect').click(); await button('Senior').click(); await button('Senior').click(); await shoot('match')
  return page.locator('.match-page > .hint').nth(1).innerText()
})
await test('Match: scores show and are in order', async () => {
  await page.getByRole('link', { name: 'See your best matches' }).click(); await page.locator('li.job .match').first().waitFor(); await shoot('browse-scored')
  const s = (await page.locator('li.job .match').allInnerTexts()).map((t) => parseInt(t)).filter((n) => !Number.isNaN(n)); check(s.every((v, i) => !i || v <= s[i - 1]), `out of order: ${s}`)
  await page.locator('li.job h3 a').first().click(); await drawer().getByText('out of 100').first().waitFor(); await drawer().getByRole('heading', { name: 'Match to you' }).evaluate((e) => e.scrollIntoView()); await shoot('job-match'); await closeJob()
  await go('insights'); const r = page.getByRole('region', { name: 'Skills to learn next' }); await r.scrollIntoViewIfNeeded(); await shoot('learn-next'); return `top ${s.slice(0, 5)}; ${(await r.innerText()).replace(/\n+/g, ' ').slice(0, 160)}`
})
await test('Match: remove all, then Undo', async () => {
  await go('match'); await button('Remove all of this').click(); equal(await button('Python').getAttribute('aria-pressed'), false, 'Python'); await button('Undo').click(); equal(await button('Python').getAttribute('aria-pressed'), true, 'Python after Undo')
})

await test('Company: opened from a job, its links, Back', async () => {
  const c = data.companies.find((x) => x.about && jobs.filter((j) => x.names.includes(j.company)).length > 3); const j = jobs.find((x) => c.names.includes(x.company))
  await go(`jobs/${j.id}`); await page.locator('.hero-company a').click(); await page.waitForURL(/companies/); await page.locator('.company-facts').waitFor(); await shoot('company')
  equal(await page.locator('.company-facts .fact', { hasText: 'Open data jobs' }).locator('strong, dd').first().innerText().then((t) => t.match(/\d+/)[0]), jobs.filter((x) => c.names.includes(x.company)).length, 'open jobs')
  await button('Back').click(); await page.waitForURL(/\/jobs\//); return c.names[0]
})
await test('Company: every company has a page that opens (60 of them)', async () => {
  const odd = []; const list = data.companies; const n = Math.min(60, list.length)
  for (let i = 0; i < n; i++) { const c = list[Math.floor((i * list.length) / n)]; await go(`companies/${encodeURIComponent(c.id)}`); const t = await page.locator('main').innerText(); if (/No open data jobs|undefined|NaN|&amp;|&#/.test(t)) odd.push(c.id); if (await wider() > 0) odd.push(`${c.id} too wide`) }
  const strange = list.filter((c) => /[/%?#]/.test(c.id)).slice(0, 3); for (const c of strange) { await go(`companies/${encodeURIComponent(c.id)}`); if (/No open data jobs/.test(await page.locator('main').innerText())) odd.push(c.id) }
  check(!odd.length, odd.join(', ')); return `${n} opened, ${strange.length} with unusual names`
})
await test('Pay: from Settings, and from a job', async () => {
  await go('settings'); await page.getByRole('link', { name: 'Compare pay in India and Dubai' }).click(); await page.locator('.pay-answer').waitFor(); const first = await page.locator('.pay-answer').innerText(); await shoot('pay')
  await page.getByLabel('Salary, in AED a month').fill('30000'); const second = await page.locator('.pay-answer').innerText(); await page.getByLabel('Salary, in ₹ lakh a year').fill('0'); await page.getByLabel('Rent, in ₹ a month').fill('50000'); const third = await page.locator('.pay-answer').innerText()
  await page.getByLabel('Rent, in ₹ a month').fill(''); await page.getByLabel('Salary, in ₹ lakh a year').fill('40'); await page.getByLabel('Salary, in AED a month').fill('')
  const j = usual.find((x) => x.salary_usd_year); await go(`jobs/${j.id}`); await page.getByRole('link', { name: /See what this pay leaves/ }).click(); await page.waitForURL(/pay\?job/); await page.locator('.pay-answer').waitFor(); await shoot('pay-from-job'); await button('Back').click(); await page.waitForURL(/\/jobs\//)
  return [first, second, third].join(' / ')
})
await test('Settings: country, appearance and backup', async () => {
  await go('settings'); await page.getByLabel('The country you work from').selectOption({ label: 'United Arab Emirates' }); await go('jobs'); equal(await total(), jobs.filter((j) => mine(j, 'AE') && senior(j)).length, 'jobs open to the UAE')
  await go('settings'); await page.getByLabel('The country you work from').selectOption({ label: 'India' }); await page.getByLabel('A country you plan to move to').selectOption(''); await page.getByLabel('A country you plan to move to').selectOption({ label: 'United Arab Emirates' })
  for (const l of ['Dark', 'Light', 'Automatic']) await button(l).click()
  const d = page.waitForEvent('download'); await button('Download a backup').click(); const file = await (await d).path(); await page.getByLabel('Restore a backup').setInputFiles(file); await page.getByText('Everything in this backup is already here').waitFor(); await shoot('settings')
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('not a backup') }); await page.getByRole('alert').waitFor(); return `a wrong file says: ${(await page.getByRole('alert').innerText()).replace(/\n+/g, ' ')}`
})
await test('Sources: the page and its folded list', async () => {
  await go('sources'); const s = page.locator('summary'); if (await s.count()) await s.first().click(); await shoot('sources'); return (await page.locator('.health').innerText()).replace(/\n+/g, ' ')
})
await test('Dark on every screen', async () => {
  await page.getByRole('switch', { name: 'Dark mode' }).click()
  for (const p of ['', 'jobs', 'insights', 'tracker', 'settings', 'sources', 'match', 'pay', `jobs/${usual[0].id}`]) { await go(p); equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(0, 0, 0)', p); await shoot(`dark-${p.split('/')[0] || 'today'}${p.includes('/') ? '-one' : ''}`) }
  await go('jobs'); await page.getByRole('switch', { name: 'Dark mode' }).click()
})
await test('An unknown address and a job that is gone', async () => { await go('nothing-here'); equal(await h1(), 'Page not found', 'title'); await go('jobs/gone'); equal(await h1(), 'This job is no longer listed', 'title'); await page.getByRole('link', { name: 'Browse open jobs' }).click(); await until(h1, 'Browse', 'title') })
if (!phone) await test('Keys: / to search, arrows between jobs, Esc to close', async () => {
  await go('jobs'); await page.locator('h1').first().click(); await page.keyboard.press('/'); check(await page.getByLabel('Search').evaluate((e) => e === document.activeElement), '/ did not go to the search')
  await page.locator('li.job h3 a').first().click(); await drawer().waitFor(); const u = page.url(); await page.keyboard.press('ArrowDown'); await page.waitForFunction((w) => location.href !== w, u); await page.keyboard.press('Escape'); await drawer().waitFor({ state: 'detached' })
})
await test('Narrow and wide windows do not scroll sideways', async () => {
  const odd = []; const size = page.viewportSize()
  for (const w of [320, 360, 375, 393, 430, 768, 1024, 1100, 1920]) { await page.setViewportSize({ width: w, height: 800 }); for (const p of ['', 'jobs', 'insights', 'tracker', 'settings', 'sources', 'match', 'pay']) { await go(p); await page.waitForTimeout(60); const x = await wider(); if (x > 0) odd.push(`${p || 'today'} at ${w}: ${x}px`) } }
  await page.setViewportSize(size); check(!odd.length, odd.join('; '))
})

const count = new Map(); for (const line of noise) { const k = line.replace(/^[^:]+: (?=console|HTTP|failed|PAGE)/, '').slice(0, 220); count.set(k, [...(count.get(k) ?? []), line.split(': ')[0]]) }
for (const [k, where] of count) console.log(`NOISE [${tag}] x${where.length} ${k} (first in: ${where[0]})`)
const failed = results.filter((r) => !r.ok)
console.log(`SUMMARY [${tag}] ${results.length - failed.length} of ${results.length} passed`)
writeFileSync(`${SHOTS}/${tag}.json`, JSON.stringify(results, null, 1))
await browser.close()
