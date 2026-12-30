import { readFileSync } from 'node:fs'

import { expect, test, type Page, type Route } from '@playwright/test'

const row = (page: Page, title: string, company: string) =>
  page.locator('li.job').filter({ hasText: title }).filter({ hasText: company })
const architect = 'Senior Data Architect at Contoso'

let problems: string[] = []

test.beforeEach(async ({ page }) => {
  problems = []
  page.on('pageerror', (error) => problems.push(error.message))
  await page.goto('')
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible()
})

test.afterEach(async ({ page }) => {
  expect(problems).toEqual([])
  // Not window.innerWidth: a phone zooms out to fit a page that is too wide, and that number grows with it.
  const extra = await page.evaluate(() => document.documentElement.scrollWidth) - page.viewportSize()!.width
  expect(extra, 'the page must not scroll sideways').toBeLessThanOrEqual(0)
})

test('new jobs open to India come first, once each, with the reason shown', async ({ page }) => {
  const job = row(page, 'Senior Data Engineer', 'Northwind')
  await expect(job).toHaveCount(1)
  await expect(job).toContainText('Open to India')
  await expect(job).toContainText('Company site')
  await expect(job).toContainText('Himalayas')
  await expect(job).toContainText('USD 70k to 95k a year')
  await expect(row(page, 'Senior Data Architect', 'Contoso')).toContainText('Also United Arab Emirates')
  await expect(row(page, 'Data & AI Engineer', 'Fabrikam')).toContainText('Worldwide')
  await expect(row(page, 'Lead Data Engineer', 'Northwind')).toHaveCount(0)
  await expect(page.locator('.jobs').getByText('Tailspin')).toHaveCount(0)
  await page.getByRole('button', { name: /Country unclear/ }).click()
  await expect(row(page, 'Staff Data Platform Engineer', 'Tailspin')).toBeVisible()
})

test('search and filters survive a reload', async ({ page }) => {
  await page.getByRole('link', { name: 'Browse' }).click()
  await page.getByLabel('Search').fill('contoso')
  await expect(page.locator('li.job')).toHaveCount(1)
  await page.reload()
  await expect(page.getByLabel('Search')).toHaveValue('contoso')
  await expect(page.locator('li.job')).toHaveCount(1)
  await page.getByRole('button', { name: 'Clear all filters' }).click()
  await expect(page.getByLabel('Search')).toHaveValue('')
  // This button leaves together with the old list, which would otherwise be replaced while it scrolls.
  await expect(page.getByRole('button', { name: 'Clear all filters' })).toHaveCount(0)
  await page.locator('li.job').last().scrollIntoViewIfNeeded()
  await expect(page.locator('li.job')).toHaveCount(34)

  await page.getByRole('button', { name: 'Filters' }).click()
  await page.getByRole('checkbox', { name: 'Not open to India' }).click()
  await page.getByRole('button', { name: 'Show 1 job' }).click()
  await expect(row(page, 'Lead Data Engineer', 'Northwind')).toContainText('Not open to India')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('workplace, job type and level are one tap, and remembered', async ({ page }) => {
  const place = (name: string) => page.getByRole('group', { name: 'Workplace' }).getByRole('button', { name, exact: true })
  await place('Hybrid').click()
  await expect(page.locator('li.job')).toHaveCount(1)
  await expect(row(page, 'Senior Data Platform Engineer', 'Northwind')).toContainText('Full-time')
  await page.reload()
  await expect(place('Hybrid')).toHaveAttribute('aria-pressed', 'true')
  await page.getByLabel('Level').selectOption('all')
  await page.getByRole('button', { name: 'Show them' }).click()
  await expect(row(page, 'Junior Data Engineer', 'Northwind')).toContainText('Workplace not stated')
  await place('On-site').click()
  await expect(page.getByText('Nothing new of this kind today')).toBeVisible()

  await page.getByRole('link', { name: 'Browse' }).click()
  await page.getByRole('button', { name: 'Filters' }).click()
  await page.getByRole('checkbox', { name: 'Needs relocation' }).click()
  await page.getByRole('button', { name: 'Show 1 job' }).click()
  const dubai = row(page, 'Lead Data Architect', 'Northwind')
  await expect(dubai).toContainText('Open to United Arab Emirates')
  await expect(dubai).toContainText('Contract')
  await page.getByLabel('Job type').selectOption({ label: 'Part-time' })
  await page.getByRole('button', { name: 'Show all jobs' }).click()
  await expect(place('All')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('li.job').first()).toBeVisible()
})

test('a filter set right after a search is kept, and Back brings the search back', async ({ page }) => {
  await page.goto('jobs')
  const role = (name: string) => page.getByRole('group', { name: 'Role' }).getByRole('button', { name })
  await page.getByLabel('Search').fill('contoso')
  await role('Data architect').click()
  await role('Data platform').click()
  await expect(page).toHaveURL(/^(?=.*q=contoso)(?=.*role=data_architect&role=data_platform)/)
  await expect(role('Data architect')).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Clear all filters' }).click()
  await role('Data and AI').click()
  await page.waitForTimeout(400) // longer than the search waits
  await expect(role('Data and AI')).toHaveAttribute('aria-pressed', 'true')
  await page.goBack()
  await page.goBack()
  await expect(page.getByLabel('Search')).toHaveValue('contoso')
})

const save = (page: Page) => page.locator('.jobs').getByRole('button', { name: `Save ${architect}` })
const openJob = (page: Page, title: string) => page.locator('.jobs').getByRole('link', { name: title, exact: true }).first().click()

test('a job can be tracked from saved to applied, with notes', async ({ page }) => {
  await save(page).click()
  await expect(save(page)).toHaveAttribute('aria-pressed', 'true')
  await openJob(page, 'Senior Data Architect')
  const job = page.getByRole('dialog', { name: 'Job' })
  await expect(job.getByRole('link', { name: 'Read and apply on the original site' })).toHaveAttribute('href', /example\.com/)
  await job.getByRole('button', { name: 'Applied', exact: true }).click()
  await expect(job.getByLabel('Applied on')).not.toHaveValue('')
  await job.getByLabel('Follow up on').fill('2020-01-02')
  await job.getByLabel('Notes').fill('Spoke to the recruiter')
  await expect(job.getByRole('status')).toHaveText('Saved')
  await job.getByRole('button', { name: 'Close' }).click()
  await expect(job).toHaveCount(0)
  await expect(page).toHaveURL(/job-tracker-agent\/$/)

  await page.getByRole('link', { name: /^Tracker/ }).click()
  await expect(page.getByRole('heading', { name: 'Applied 1' })).toBeVisible()
  await expect(page.locator('.board').getByText(/Follow-up was due/)).toBeVisible()
  await page.getByLabel(`Status of ${architect}`).selectOption('interviewing')
  await expect(page.getByRole('heading', { name: 'Interviewing 1' })).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('heading', { name: 'Applied 1' })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Spoke to the recruiter')).toBeVisible()
})

test('a job shows what the posting states, and what it leaves out', async ({ page }) => {
  const job = row(page, 'Senior Data Engineer', 'Northwind')
  await expect(job).toContainText('5+ years')
  await openJob(page, 'Senior Data Engineer')
  const fact = (name: string) => page.locator('.fact').filter({ has: page.getByText(name, { exact: true }) })
  await expect(fact('Experience')).toContainText('5+ years of experience in data engineering')
  await expect(fact('Pay')).toContainText('lakh a year')
  await expect(fact('Pay')).toContainText('AED')
  await expect(fact('Visa help')).toContainText('Not offered')
  await expect(fact('Relocation help')).toContainText('Offered')
  await expect(fact('Working hours')).toContainText('4 hours must overlap')
  await expect(fact('Working hours')).toContainText('Berlin time is')
  await expect(page.getByRole('list', { name: 'Must have' }).getByRole('listitem')).toHaveText(['Python', 'SQL', 'Airflow'])
  await expect(page.getByRole('list', { name: 'Nice to have' }).getByRole('listitem')).toHaveText(['Kafka', 'Terraform'])
  await expect(page.getByRole('list', { name: 'Also named' })).toContainText('Snowflake')

  await page.goto('jobs')
  await page.getByRole('button', { name: /^Filters/ }).click()
  await page.locator('label.check', { hasText: 'Offers relocation help' }).click()
  await expect(page.getByRole('checkbox', { name: 'Offers relocation help' })).toBeChecked()
  await page.getByLabel('Asks for at most').selectOption('5')
  await page.getByRole('button', { name: 'Show 1 job' }).click()
  await expect(row(page, 'Senior Data Engineer', 'Northwind')).toBeVisible()
  await page.getByRole('button', { name: /^Filters/ }).click()
  await page.getByLabel('Asks for at most').selectOption('3')
  await expect(page.getByRole('button', { name: 'Show 0 jobs' })).toBeVisible()
})

test('the arrows of a shelf follow its cards', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'A phone has no arrows')
  const place = (name: string) => page.getByRole('group', { name: 'Workplace' }).getByRole('button', { name, exact: true }).click()
  const forward = page.getByRole('button', { name: 'Forward in Best matches' })
  await expect(forward).toBeEnabled()
  await place('Hybrid')
  await expect(page.locator('.card')).toHaveCount(1)
  await expect(forward).toBeDisabled()
  await place('All')
  await expect(forward).toBeEnabled()
})

test('pay that is not stated says so', async ({ page }) => {
  await openJob(page, 'Senior Data Architect')
  await expect(page.locator('.fact').filter({ has: page.getByText('Pay', { exact: true }) })).toContainText('Not stated')
})

test('every screen fits a small phone', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'Phone only')
  await page.setViewportSize({ width: 360, height: 740 })
  const { jobs } = await (await page.request.get('data/jobs.json')).json()
  for (const path of ['', 'jobs', `jobs/${jobs[0].id}`, 'insights', 'tracker', 'sources', 'settings', 'match', 'pay']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path || 'today').toBeLessThanOrEqual(360)
  }
})

test('jobs can be stepped through without going back to the list', async ({ page }) => {
  await page.locator('.jobs').getByRole('link').first().click()
  const job = page.getByRole('dialog', { name: 'Job' })
  const title = () => job.getByRole('heading', { level: 1 }).innerText()
  const first = await title() + page.url()
  await expect(job.getByRole('button', { name: 'Previous job' })).toBeDisabled()
  await job.getByRole('button', { name: 'Next job' }).click()
  // The address changes just before the job does, so wait for the job itself.
  await expect(job.getByRole('button', { name: 'Previous job' })).toBeEnabled()
  expect(await title() + page.url()).not.toBe(first)
  await page.keyboard.press('ArrowUp')
  await expect.poll(async () => (await title()) + page.url()).toBe(first)
  await page.reload()
  await expect(job).toBeVisible()
  await page.goBack()
  await expect(job).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible()
})

test('a card can be dragged to another column', async ({ page }, info) => {
  test.skip(info.project.name === 'phone', 'A phone uses the menu on the card')
  await save(page).click()
  await page.getByRole('link', { name: /^Tracker/ }).click()
  await page.locator('.tracked').dragTo(page.locator('.column.offer'))
  await expect(page.getByRole('heading', { name: 'Offer 1' })).toBeVisible()
})

test('touch: pulling a row saves it, and pulling the sheet down closes it', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'Touch only')
  const pull = async (x: number, y: number, dx: number, dy: number) => {
    const touch = await page.context().newCDPSession(page)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 8; i++) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }] })
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  const target = row(page, 'Senior Data Architect', 'Contoso')
  await target.scrollIntoViewIfNeeded()
  await page.waitForTimeout(600) // the entrance animation
  const box = (await target.boundingBox())!
  await pull(box.x + 80, box.y + 50, 180, 4)
  await expect(save(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await openJob(page, 'Senior Data Architect')
  const sheet = page.getByRole('dialog', { name: 'Job' })
  await page.waitForTimeout(600)
  const top = (await sheet.boundingBox())!
  await pull(top.x + top.width / 2, top.y + 12, 0, 320)
  await expect(sheet).toHaveCount(0)
})

test('notes saved by the first version are still there', async ({ page }) => {
  const [job] = (await (await page.request.get('data/jobs.json')).json()).jobs
  // Exactly what version 1 wrote.
  delete job.workplace
  delete job.employment
  await page.evaluate((job) => {
    localStorage.setItem('job-tracker-notes', JSON.stringify({
      [job.id]: { status: 'applied', notes: 'From version 1', applied_on: '2026-12-30', follow_up_on: null, job, updated_at: '2026-12-30T02:30:00.000Z' },
    }))
    localStorage.setItem('job-tracker-settings', JSON.stringify({ home: 'AE', future: '' }))
  }, job)
  await page.goto('tracker')
  await expect(page.getByText('From version 1')).toBeVisible()
  await page.goto('settings')
  await expect(page.getByLabel('The country you work from')).toHaveValue('AE')
})

test('a backup brings the tracker back in an empty browser', async ({ page, browser, baseURL }) => {
  await save(page).click()
  await page.getByRole('link', { name: 'Settings' }).click()
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download a backup' }).click()
  const file = await (await waiting).path()
  expect(JSON.parse(readFileSync(file, 'utf8')).app).toBe('job-tracker')
  await expect(page.getByText('Last backup:')).toBeVisible()

  const other = await browser.newContext({ baseURL })
  const empty = await other.newPage()
  await empty.goto('settings')
  await empty.getByLabel('Restore a backup').setInputFiles(file)
  await expect(empty.getByRole('status')).toHaveText('Restored 1 job')
  await empty.getByRole('link', { name: /^Tracker/ }).click()
  await expect(empty.getByLabel(`Status of ${architect}`)).toHaveValue('saved')
  await other.close()
})

test('notes kept in a private repository appear on another device', async ({ page, browser, baseURL }, info) => {
  let file = '', version = 0
  const github = async (route: Route) => {
    const { url, method, body } = { url: route.request().url(), method: route.request().method(), body: route.request().postData() }
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    const answer = (json: unknown, status = 200) => route.fulfill({ status, headers, json })
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (!url.includes('/contents/')) return answer({ private: true })
    if (method !== 'PUT') return file ? answer({ sha: `v${version}`, content: file, encoding: 'base64' }) : answer({}, 404)
    const { sha, content } = JSON.parse(body!)
    if (sha !== (file ? `v${version}` : undefined)) return answer({}, 409)
    file = content
    version++
    return answer({})
  }
  const refused: string[] = []
  page.on('console', (m) => { if (m.text().includes('Content Security Policy')) refused.push(m.text()) })
  const connect = async (on: Page) => {
    await on.getByRole('link', { name: 'Settings' }).click()
    await on.getByLabel('Repository').fill('solon/upstream-notes')
    await on.getByLabel('Key', { exact: true }).fill('github_pat_abc')
    if (process.env.SHOTS && on === page) await on.screenshot({ path: `${process.env.SHOTS}/connect-${info.project.name}.png`, fullPage: true })
    await on.getByRole('button', { name: 'Connect', exact: true }).click()
    await expect(on.getByText('Saved on GitHub')).toBeVisible()
  }
  await page.route('https://api.github.com/**', github)
  await save(page).click()
  await connect(page)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/connected-${info.project.name}.png` })

  const other = await browser.newContext({ baseURL, viewport: page.viewportSize() })
  const phone = await other.newPage()
  await phone.route('https://api.github.com/**', github)
  await phone.goto('')
  await connect(phone)
  await phone.getByRole('link', { name: 'Tracker' }).click()
  await phone.getByLabel('Status of Senior Data Architect at Contoso').selectOption('applied')
  await expect.poll(() => version).toBe(2)

  await page.reload()
  await page.getByRole('link', { name: 'Tracker' }).click()
  await expect(page.getByLabel('Status of Senior Data Architect at Contoso')).toHaveValue('applied')
  await other.close()
  expect(refused).toEqual([])
})

test('a tracked job stays after the employer takes it down', async ({ page }) => {
  await save(page).click()
  await page.route('**/data/jobs.json', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), jobs: [] } })
  })
  await page.goto('tracker')
  await expect(page.getByText('No longer listed')).toBeVisible()
  await page.getByRole('link', { name: 'Senior Data Architect', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Senior Data Architect' })).toBeVisible()
})

test('a check that has stopped is announced, and a list that fails to load can be retried', async ({ page }) => {
  await page.route('**/data/jobs.json', async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    data.runs[0].started_at = new Date(Date.now() - 48 * 3_600_000).toISOString()
    await route.fulfill({ response, json: data })
  })
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('out of date')
  await page.unroute('**/data/jobs.json')
  await page.route('**/data/jobs.json', (route) => route.abort())
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Check your connection', { timeout: 15_000 })
  await page.unroute('**/data/jobs.json')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible()
})

test('a source that failed is named with the reason', async ({ page }, info) => {
  if (info.project.name === 'phone') {
    await page.getByRole('link', { name: 'Settings' }).click()
    await page.getByRole('link', { name: 'Sources and daily checks' }).click()
  } else await page.getByRole('link', { name: 'Sources', exact: true }).click()
  await expect(page.getByText('43 of 44 sources worked in the last check.')).toBeVisible()
  await expect(page.getByText('41 boards')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'brokenco' })).toContainText('503')
})

test('the sources screen says on which mornings the list was ready in time', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-06T06:00:00Z'))
  await page.route('**/data/jobs.json', async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    const run = (day: string, start: string, end: string) => ({ ...data.runs[0], started_at: `${day}T${start}Z`, finished_at: `${day}T${end}Z` })
    data.runs = [run('2027-01-06', '01:40:00', '01:52:00'), run('2027-01-05', '08:37:00', '08:40:00'), run('2027-01-03', '01:40:00', '01:50:00')]
    await route.fulfill({ response, json: data })
  })
  await page.goto('sources')
  await page.getByText('On time on 1 of the last 3 days').click()
  const day = (name: string) => page.getByRole('listitem').filter({ hasText: name }).first()
  await expect(day('6 Jan')).toContainText('Ready at 07:22')
  await expect(day('5 Jan')).toContainText('Late, ready at 14:10')
  await expect(day('4 Jan')).toContainText('No check')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/mornings-${test.info().project.name}.png` })
})

test('moving country changes the labels', async ({ page }) => {
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByLabel('The country you work from').selectOption({ label: 'United Arab Emirates' })
  await page.getByLabel('A country you plan to move to').selectOption({ label: 'None' })
  await page.getByRole('link', { name: 'Today' }).click()
  await expect(row(page, 'Senior Data Architect', 'Contoso')).toContainText('Open to United Arab Emirates')
  await expect(row(page, 'Senior Data Engineer', 'Northwind')).toHaveCount(0)
})

test('charts narrow each other and lead to the same jobs', async ({ page }) => {
  await page.goto('')
  await page.getByRole('link', { name: 'This week in data engineering' }).click()
  await expect(page.getByRole('heading', { name: 'Insights' })).toBeVisible()
  const places = page.getByRole('region', { name: 'Where the jobs are' })
  await places.getByRole('button', { name: /^India/ }).click()
  await page.getByRole('region', { name: 'Remote, hybrid or on-site' }).getByRole('button', { name: /^Hybrid:/ }).click()
  await expect(page.getByRole('link', { name: 'Show 1 job' })).toBeVisible()
  await page.reload()
  await page.getByRole('link', { name: 'Show 1 job' }).click()
  await expect(page.getByText('Senior Data Platform Engineer')).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: '1 job' })).toBeVisible()
  await page.getByRole('button', { name: 'Remove Hybrid' }).click()
  await page.getByLabel('Search').fill('junior')
  await expect(page.getByText('Junior Data Engineer')).toBeVisible() // every level, unlike the usual view
  await page.getByRole('button', { name: 'Back to my view' }).click()
  await expect(page.getByLabel('Level')).toHaveValue('senior')
})

test('charts can be read as tables and with the keyboard', async ({ page }) => {
  await withHistory(page)
  await page.goto('insights')
  await page.getByRole('button', { name: 'Where the jobs are as a table' }).click()
  await expect(page.getByRole('row', { name: /^India/ })).toBeVisible()
  const time = page.getByRole('region', { name: 'Jobs over time' })
  await expect(time.getByText('130 open on')).toBeVisible()
  await time.getByRole('img').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(time.getByText('110 open on')).toBeVisible()
  await time.getByRole('button', { name: 'New each day' }).click()
  await expect(time.getByText('30 new on')).toBeVisible()
})

/** The seed has only today, and a line needs earlier days. */
async function withHistory(page: Page) {
  await page.route('**/data/jobs.json', async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    data.history = [['2026-12-27', 100, 0, 0], ['2026-12-28', 110, 14, 4], ['2026-12-29', 130, 30, 10]]
      .map(([date, open, added, closed]) => ({ date, open, new: added, closed }))
    await route.fulfill({ response, json: data })
  })
}

test('one press switches between light and dark, and the choice is kept', async ({ page }) => {
  const paper = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)
  const stored = () => page.evaluate(() => localStorage.getItem('job-tracker-appearance'))
  await page.emulateMedia({ colorScheme: 'light' })
  const dark = page.getByRole('switch', { name: 'Dark mode' })
  await expect(dark).not.toBeChecked()
  await dark.click()
  await expect(dark).toBeChecked()
  expect(await paper()).toBe('rgb(0, 0, 0)')
  await expect(page.locator('meta[name=theme-color]').first()).toHaveAttribute('content', '#000000')
  await page.goto('jobs')
  await expect(dark).toBeChecked()
  await dark.click()
  await expect.poll(paper).toBe('rgb(255, 255, 255)')
  // The same as the device again, so it follows the device from now on.
  expect(await stored()).toBe('"system"')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(dark).toBeChecked()
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Light', exact: true }).click()
  await expect(dark).not.toBeChecked()
})

test('a company page adds up what its postings say', async ({ page }) => {
  await page.route('**/data/jobs.json', async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    const northwind = data.companies.find((c: { id: string }) => c.id === 'northwind')
    Object.assign(northwind, { uk_sponsor: true, closed: 4, days_open: 21 })
    await route.fulfill({ response, json: data })
  })
  await page.goto('')
  await openJob(page, 'Senior Data Engineer')
  await page.getByRole('dialog', { name: 'Job' }).getByRole('link', { name: 'Northwind' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Northwind' })).toBeVisible()
  await expect(page.getByText('moves fresh food from 4,000 farms')).toBeVisible()
  await expect(page.getByRole('link', { name: 'a job posting' })).toHaveAttribute('href', 'https://example.com/jobs/n1')
  const fact = (name: string) => page.locator('.fact').filter({ has: page.getByText(name, { exact: true }) })
  await expect(fact('Open data jobs')).toContainText('5')
  await expect(fact('Open to')).toContainText('India')
  await expect(fact('Pay')).toContainText('$95k a year')
  await expect(fact('Visa help')).toContainText('Not offered in 1 job')
  await expect(fact('UK visas')).toContainText('Licensed sponsor')
  await expect(fact('Jobs closed')).toContainText('after about 21 days')
  await expect(fact('Size')).toContainText('more than 1,500 employees')
  await expect(fact('Funding')).toContainText('Not stated')
  await expect(page.locator('li.job')).toHaveCount(5) // every level and country, unlike Browse
  await page.reload()
  await openJob(page, 'Lead Data Architect')
  await expect(page.getByRole('dialog', { name: 'Job' })).toBeVisible()
  await page.goBack()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
  await page.goto('companies/nobody')
  await expect(page.getByText('No open data jobs here now')).toBeVisible()
})

test('pay is compared with similar jobs, and between India and Dubai', async ({ page }) => {
  await page.route('**/data/jobs.json', async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    const job = data.jobs.find((j: { salary_usd_year: number | null }) => j.salary_usd_year)
    data.jobs.push(...[60, 80, 100, 120, 140].map((k) => ({ ...job, id: `paid-${k}`, company: `Paid ${k}`, salary_usd_year: k * 1000 })))
    data.rates = { ...data.rates, USD: 1, INR: 93.46, AED: 3.6725 }
    await route.fulfill({ response, json: data })
  })
  await page.goto('')
  await openJob(page, 'Senior Data Engineer')
  const similar = page.locator('.fact').filter({ hasText: 'Similar jobs pay' })
  await expect(similar).toContainText('USD 80k to 120k a year')
  await expect(similar).toContainText('5 jobs at 5 companies')
  await expect(similar).toContainText('more than 2 of them')
  await page.getByRole('link', { name: 'See what this pay leaves in India and Dubai' }).click()
  const answer = page.getByRole('status').filter({ hasText: 'Dubai' })
  await expect(page.getByLabel('Salary, in ₹ lakh a year')).toHaveValue('88.8')
  await expect(page.getByLabel('Salary, in AED a month')).toHaveValue('29100')
  await expect(answer).toContainText('% less')

  // What was opened from a job leaves the saved figures alone.
  await page.goto('settings')
  await page.getByRole('link', { name: 'Compare pay in India and Dubai' }).click()
  await expect(page.getByLabel('Salary, in ₹ lakh a year')).toHaveValue('40')
  await expect(answer).toContainText('you need about AED 37,000 a month')
  await expect(page.getByRole('row', { name: 'Income tax' })).toContainText('₹7.9 lakh')
  await page.getByLabel('Salary, in AED a month').fill('50000')
  await page.getByLabel('Rent, in ₹ a month').fill('30000')
  await expect(answer).toContainText('% more')
  await page.reload()
  await expect(page.getByLabel('Salary, in AED a month')).toHaveValue('50000')
  await page.getByLabel('Salary, in AED a month').fill('')
  await expect(answer).toContainText('you need about')
})

const CV = `<h1>Asha Example</h1><p>asha.private@example.com, +91 98200 12345</p><p>Data engineer who builds pipelines in Python, SQL and PySpark on Google BigQuery.</p>
  <h2>Experience</h2><h3>Senior Data Engineer, Acme</h3><p>Jan 2020 - Present</p><p>Orchestrated dbt models with Airflow.</p>
  <h3>Data Engineer, Globex</h3><p>Jan 2017 - Dec 2019</p><h2>Education</h2><p>B.Tech, 2012 - 2016</p>`

test('a CV is read in the browser, only its skills are kept, and jobs are scored', async ({ page, context }) => {
  const maker = await context.newPage()
  await maker.setContent(CV)
  const pdf = await maker.pdf()
  await maker.close()
  const sent: string[] = []
  page.on('request', (r) => { if (r.method() !== 'GET' || !r.url().startsWith('http://localhost') || /asha/i.test(r.url())) sent.push(r.url()) })

  await page.getByRole('link', { name: 'See how well each job fits you' }).click()
  const pick = page.getByLabel('Choose your CV')
  await pick.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Python') })
  await expect(page.getByRole('alert')).toContainText('Choose a PDF or a Word file')
  await pick.setInputFiles({ name: 'cv.pdf', mimeType: 'application/pdf', buffer: pdf })
  await expect(page.locator('.found')).toContainText('Found 6 skills')
  const years = new Date().getFullYear() - 2017
  await expect(page.getByLabel('Years in data work')).toHaveValue(String(new Date().getMonth() === 11 ? years + 1 : years))
  const skill = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(skill('BigQuery')).toHaveAttribute('aria-pressed', 'true')
  await expect(skill('Snowflake')).toHaveAttribute('aria-pressed', 'false')
  await skill('Spark').click()
  await skill('Terraform').click()
  await page.getByLabel('Years in data work').fill('4')
  await page.reload()
  await expect(skill('Spark')).toHaveAttribute('aria-pressed', 'false')
  await expect(skill('Terraform')).toHaveAttribute('aria-pressed', 'true')
  expect(sent).toEqual([])
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/asha|globex|98200/i)

  await page.getByRole('link', { name: 'Today' }).click()
  await expect(page.getByRole('link', { name: 'See how well each job fits you' })).toHaveCount(0)
  await expect(row(page, 'Senior Data Architect', 'Contoso')).toContainText('Too little detail to match')
  // 3 of 3 must-haves, 4 of 5 years, the role and level, 1 of 2 nice to have.
  await expect(row(page, 'Senior Data Engineer', 'Northwind')).toContainText('91% match')
  await openJob(page, 'Senior Data Engineer')
  const job = page.getByRole('dialog', { name: 'Job' })
  await expect(job.getByText('91 out of 100')).toBeVisible()
  await expect(job.getByText('Asks for 5, you have 4')).toBeVisible()
  await expect(job.getByRole('list', { name: 'Missing, but optional' })).toHaveText('Kafka')

  await page.goto('insights')
  await expect(page.getByRole('region', { name: 'Skills to learn next' })).toContainText('No single skill')
  await page.goto('match')
  await skill('Airflow').click()
  await skill('SQL').click()
  await page.goto('insights')
  await expect(page.getByRole('region', { name: 'Skills to learn next' }).getByRole('button', { name: /^Airflow/ })).toBeVisible()
  await page.goto('match')
  await page.getByRole('button', { name: 'Remove all of this' }).click()
  await expect(skill('Python')).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(skill('Python')).toHaveAttribute('aria-pressed', 'true')
})

for (const scheme of ['light', 'dark'] as const) {
  test(`screens look right, ${scheme}`, async ({ page }, info) => {
    const { jobs } = await (await page.request.get('data/jobs.json')).json()
    await page.evaluate((jobs) => {
      const plan: [string, string, string][] = [
        ['Contoso', 'interviewing', 'Second call went well. Send the lakehouse case study.'], ['Fabrikam', 'offer', 'Asked for a week to decide.'],
        ['Kestrel Data', 'applied', ''], ['Cobalt Yard', 'applied', 'Referred by a former colleague.'], ['Relecloud', 'saved', ''],
        ['Alpine Loop', 'saved', ''], ['Litware', 'saved', ''], ['Marigold', 'rejected', ''],
      ]
      const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
      localStorage.setItem('job-tracker-notes', JSON.stringify(Object.fromEntries(plan.map(([company, status, notes], i) => {
        const job = jobs.find((j: { company: string }) => j.company === company)
        return [job.id, {
          status, notes, job, updated_at: new Date(Date.now() - i * 1000).toISOString(),
          applied_on: status === 'saved' ? null : day(-6 - i), follow_up_on: company === 'Contoso' ? day(2) : null,
        }]
      }))))
      localStorage.setItem('job-tracker-profile', JSON.stringify({
        skills: ['Python', 'SQL', 'BigQuery', 'dbt', 'Airflow', 'Terraform', 'AWS', 'Git', 'Data modelling'], years: 9,
        roles: ['data_engineer', 'data_architect', 'data_platform', 'ai_data'], levels: ['senior', 'lead', 'staff', 'principal', 'architect'],
      }))
    }, jobs)
    const shoot = async (name: string) => {
      await page.waitForTimeout(700)
      await info.attach(name, { body: await page.screenshot(), contentType: 'image/png' })
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-${name}.png` })
    }
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto('')
    await openJob(page, 'Senior Data Engineer')
    await shoot(`job-${scheme}`)
    await page.getByRole('heading', { name: 'Match to you' }).evaluate((e) => e.scrollIntoView())
    await shoot(`job-match-${scheme}`)
    for (const [name, path] of [['today', ''], ['browse', 'jobs'], ['insights', 'insights'], ['tracker', 'tracker'], ['sources', 'sources'], ['settings', 'settings'], ['match', 'match'], ['company', 'companies/northwind'], ['pay', 'pay']]) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await shoot(`${name}-${scheme}`)
    }
    await page.goto('jobs')
    await page.getByRole('button', { name: 'Filters' }).click()
    await shoot(`filters-${scheme}`)
  })
}
