import { readFileSync } from 'node:fs'

import { expect, test, type Page } from '@playwright/test'

const row = (page: Page, title: string, company: string) =>
  page.locator('li.job').filter({ hasText: title }).filter({ hasText: company })
const architect = 'Senior Data Architect at Contoso'

let problems: string[] = []

test.beforeEach(async ({ page }) => {
  problems = []
  page.on('pageerror', (error) => problems.push(error.message))
  await page.goto('')
  await expect(page.getByRole('heading', { name: 'New today' })).toBeVisible()
})

test.afterEach(async ({ page }) => {
  expect(problems).toEqual([])
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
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
  await expect(page.getByText('Tailspin')).toHaveCount(0)
  await page.getByRole('button', { name: /Country unclear/ }).click()
  await expect(row(page, 'Staff Data Platform Engineer', 'Tailspin')).toBeVisible()
})

test('search and filters survive a reload', async ({ page }) => {
  await page.getByRole('link', { name: 'All jobs' }).click()
  await page.getByLabel('Search').fill('contoso')
  await expect(page.locator('li.job')).toHaveCount(1)
  await page.reload()
  await expect(page.getByLabel('Search')).toHaveValue('contoso')
  await expect(page.locator('li.job')).toHaveCount(1)
  await page.getByRole('button', { name: 'Clear all filters' }).click()
  await expect(page.getByLabel('Search')).toHaveValue('')
  await expect(page.getByText('Page 1 of 2')).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('Page 2 of 2')).toBeVisible()

  const details = page.locator('.filters details')
  if ((await details.getAttribute('open')) === null) await details.locator('summary').click()
  await page.getByLabel('Not open to India').click()
  await expect(page.getByLabel('Not open to India')).toBeChecked()
  await expect(row(page, 'Lead Data Engineer', 'Northwind')).toContainText('Not open to India')
})

test('a filter set right after a search is kept, and Back brings the search back', async ({ page }) => {
  await page.goto('jobs')
  const details = page.locator('.filters details')
  if ((await details.getAttribute('open')) === null) await details.locator('summary').click()
  await page.getByLabel('Search').fill('contoso')
  await page.getByRole('checkbox', { name: 'Data architect', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Senior', exact: true }).click()
  await expect(page).toHaveURL(/role=data_architect.*level=senior.*q=contoso/)
  await expect(page.getByRole('checkbox', { name: 'Data architect', exact: true })).toBeChecked()
  await page.getByRole('button', { name: 'Clear all filters' }).click()
  await page.getByRole('checkbox', { name: 'Lead', exact: true }).click()
  await page.waitForTimeout(400) // longer than the search waits
  await expect(page.getByRole('checkbox', { name: 'Lead', exact: true })).toBeChecked()
  await page.goBack()
  await page.goBack()
  await expect(page.getByLabel('Search')).toHaveValue('contoso')
})

test('a job can be tracked from saved to applied, with notes', async ({ page }) => {
  await page.getByRole('button', { name: 'Save Senior Data Architect at Contoso' }).click()
  await expect(page.getByRole('button', { name: 'Save Senior Data Architect at Contoso' })).toHaveText('Saved')
  await page.getByRole('link', { name: 'Senior Data Architect', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Read and apply on the original site' })).toHaveAttribute('href', /example\.com/)
  await page.getByLabel('Status').selectOption('applied')
  await expect(page.getByLabel('Applied on')).not.toHaveValue('')
  await page.getByLabel('Follow up on').fill('2020-01-02')
  await page.getByLabel('Notes').fill('Spoke to the recruiter')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('status')).toHaveText('Saved')

  await page.getByRole('link', { name: 'My tracker' }).click()
  await expect(page.getByRole('heading', { name: /Applied/ })).toBeVisible()
  await expect(page.getByText('Spoke to the recruiter')).toBeVisible()
  await expect(page.getByText(/Follow-up was due/)).toBeVisible()
  await page.getByLabel('Status of Senior Data Architect at Contoso').selectOption('interviewing')
  await expect(page.getByRole('heading', { name: /Interviewing/ })).toBeVisible()
  await expect(page.getByText('Spoke to the recruiter')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Spoke to the recruiter')).toBeVisible()
})

test('a backup brings the tracker back in an empty browser', async ({ page, browser, baseURL }) => {
  await page.getByRole('button', { name: `Save ${architect}` }).click()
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
  await empty.getByRole('link', { name: 'My tracker' }).click()
  await expect(empty.getByLabel(`Status of ${architect}`)).toHaveValue('saved')
  await other.close()
})

test('a tracked job stays after the employer takes it down', async ({ page }) => {
  await page.getByRole('button', { name: `Save ${architect}` }).click()
  await page.route('**/data/jobs.json', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), jobs: [] } })
  })
  await page.goto('tracker')
  await expect(page.getByText('No longer listed')).toBeVisible()
  await page.getByRole('link', { name: 'Senior Data Architect' }).click()
  await expect(page.getByRole('heading', { name: 'Senior Data Architect' })).toBeVisible()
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
  await expect(page.getByRole('heading', { name: 'New today' })).toBeVisible()
})

test('a source that failed is named with the reason', async ({ page }) => {
  await page.getByRole('link', { name: 'Source health' }).click()
  await expect(page.getByText('2 of 3 sources worked in the last check.')).toBeVisible()
  await expect(page.getByRole('row', { name: /brokenco/ })).toContainText('503')
})

test('moving country changes the labels', async ({ page }) => {
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByLabel('The country you work from').selectOption({ label: 'United Arab Emirates' })
  await page.getByLabel('A country you plan to move to').selectOption({ label: 'None' })
  await page.getByRole('link', { name: 'New today' }).click()
  await expect(row(page, 'Senior Data Architect', 'Contoso')).toContainText('Open to United Arab Emirates')
  await expect(row(page, 'Senior Data Engineer', 'Northwind')).toHaveCount(0)
})

test('screens look right', async ({ page }, info) => {
  await page.getByRole('button', { name: `Save ${architect}` }).click()
  await page.getByRole('link', { name: 'Senior Data Engineer', exact: true }).first().click()
  const job = page.url()
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const [name, path] of [['new', ''], ['jobs', 'jobs'], ['job', job], ['tracker', 'tracker'], ['sources', 'sources'], ['settings', 'settings']]) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByText('Loading')).toHaveCount(0)
      await info.attach(`${name}-${scheme}`, { body: await page.screenshot(), contentType: 'image/png' })
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-${name}-${scheme}.png` })
    }
  }
})
