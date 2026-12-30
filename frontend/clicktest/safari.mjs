// Presses through the live site in the real Safari, on a Mac or in an iPhone simulator, through Apple's own safaridriver.
//   node clicktest/safari.mjs <address> <mac|iphone> <folder for screenshots>
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const [BASE, KIND, SHOTS] = process.argv.slice(2)
mkdirSync(SHOTS, { recursive: true })
const driver = spawn('safaridriver', ['-p', '4445'], { stdio: 'inherit' })
driver.on('exit', (code, signal) => console.log(`start: safaridriver ended, ${code} ${signal}`))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await wait(2000)
const call = async (method, path, body) => {
  const r = await fetch(`http://localhost:4445${path}`, { method, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(180_000) })
  const { value } = await r.json(); if (value?.error) throw new Error(`${value.error}: ${value.message}`); return value
}
const caps = KIND === 'iphone' ? { browserName: 'safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceType': 'iPhone', ...(process.env.UDID ? { 'safari:deviceUDID': process.env.UDID } : {}) } : { browserName: 'safari' }
let made; for (let i = 0; i < 3 && !made; i++) made = await call('POST', '/session', { capabilities: { alwaysMatch: caps } }).catch((e) => { console.log(`start ${i}: ${e.message} ${e.cause ?? ''}`); return wait(5000) })
if (!made) { driver.kill(); process.exit(1) }
console.log('BROWSER', JSON.stringify(made.capabilities))
const s = `/session/${made.sessionId}`
const js = (script, ...args) => call('POST', `${s}/execute/sync`, { script, args })
const KEY = 'element-6066-11e4-a52e-4f735466cecf'
const find = async (value, using = 'css selector') => { for (let i = 0; i < 40; i++) { const e = await call('POST', `${s}/element`, { using, value }).catch(() => null); if (e) return e[KEY]; await wait(200) } throw new Error(`not found: ${value}`) }
const press = async (value, using) => { const id = await find(value, using); await js('arguments[0].scrollIntoView({ block: "center" })', { [KEY]: id }); await wait(250); await call('POST', `${s}/element/${id}/click`, {}); await wait(700) }
const named = (name) => press(`//button[normalize-space(.)="${name}" or @aria-label="${name}"]`, 'xpath')
const type = async (value, text) => call('POST', `${s}/element/${await find(value)}/value`, { text })
const text = (q) => js('return document.querySelector(arguments[0])?.innerText ?? ""', q)
const go = async (p) => { await call('POST', `${s}/url`, { url: BASE + p }); await find('h1'); await wait(600) }
// A picture of the whole screen, because safaridriver's own pictures of this page come out blank.
const shoot = async (name) => { const to = `${SHOTS}/safari-${KIND}-${name}.png`; if (KIND === 'iphone') execFileSync('xcrun', ['simctl', 'io', 'booted', 'screenshot', to]); else execFileSync('screencapture', ['-x', to]) }
const own = async (name) => writeFileSync(`${SHOTS}/safari-${KIND}-own-${name}.png`, Buffer.from(await call('GET', `${s}/screenshot`), 'base64'))
const check = (ok, what) => { if (!ok) throw new Error(what) }
let bad = 0, n = 0
const test = async (name, run) => {
  n++
  try {
    const note = await run(); const w = await js('return [document.documentElement.scrollWidth, screen.width, innerWidth, visualViewport.scale]')
    const limit = KIND === 'iphone' ? w[1] : w[2]; check(w[0] <= limit, `the page is ${w[0]}px wide on a ${limit}px screen`)
    console.log(`ok   [safari-${KIND}] ${name}${note ? `: ${note}` : ''}`)
  } catch (e) { bad++; console.log(`FAIL [safari-${KIND}] ${name}: ${e.message.slice(0, 300)}`); await shoot(`FAIL-${name.replace(/\W+/g, '-').slice(0, 40)}`).catch(() => {}) }
}
const count = async () => { await wait(500); return Number((await text('.section-head h2[role=status]')).replace(/\D/g, '')) }

if (KIND === 'mac') await call('POST', `${s}/window/rect`, { width: 1280, height: 860 })
await test('Today', async () => { await go(''); await js('window.__errors = []; addEventListener("error", (e) => __errors.push(e.message))'); await shoot('today'); await own('today'); return text('.lead') })
await test('What Safari says it painted', async () => {
  const state = await js(`const o = (q) => { const e = document.querySelector(q); const c = getComputedStyle(e), r = e.getBoundingClientRect(); return [q, c.opacity, c.visibility, c.color, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)].join(' ') }; return [document.visibilityState, document.hasFocus(), innerWidth, innerHeight, o('.navigation'), o('.screen'), o('h1'), o('li.job'), document.getAnimations().map((a) => a.animationName + ' ' + a.playState + ' ' + a.currentTime).slice(0, 5).join('; ')].join(' | ')`)
  await call('POST', `${s}/url`, { url: 'https://example.com/' }); await wait(800); await own('example'); await shoot('example'); await go(''); return state
})
await test('Today: Hybrid and back to All', async () => { await named('Hybrid'); await named('All') })
await test('A shelf card opens its job, Close returns', async () => { await press('.shelf .card h3 a'); await find('dialog[open] h1'); await wait(500); await shoot('job'); const t = await text('dialog h1'); await named('Next job'); await named('Close'); check(!(await js('return document.querySelector("dialog")')), 'the job is still open'); return t })
await test('Save a job, set Applied, write a note', async () => {
  await press('.jobs button.save'); await press('.jobs li.job h3 a'); await named('Applied'); check(await js('return document.querySelector("dialog input[type=date]").value'), 'no applied date')
  await type('dialog textarea', 'Safari note'); await wait(400); await shoot('job-tracked'); await named('Close')
})
await test('Tracker keeps it after a reload', async () => { await press('nav a[href$="/tracker"]'); await call('POST', `${s}/refresh`, {}); await find('.tracked'); await wait(500); check((await text('.board')).includes('Safari note'), 'the note is gone'); await shoot('tracker') })
await test('Browse and search', async () => { await go('jobs'); const all = await count(); await shoot('browse'); await type('input[type=search]', 'snowflake'); const some = await count(); check(some > 0 && some < all, `${all} then ${some}`); await shoot('search'); return `${all} then ${some}` })
await test('Filters', async () => { await go('jobs'); const all = await count(); await press('.filter-button'); await find('dialog[open] .filters'); await shoot('filters'); await press('//label[contains(., "Shows a salary")]', 'xpath'); await press('.filters .pill.large'); const some = await count(); check(some < all, `${all} then ${some}`); return `${all} then ${some}` })
await test('Insights: press a bar', async () => { await go('insights'); await find('.map svg'); await wait(600); await shoot('insights'); await press('.where .bars li button'); check(await text('.insight-bar .chip'), 'nothing was picked'); await js('document.querySelector("[aria-label=\'Skills in demand\']").scrollIntoView()'); await wait(500); await shoot('insights-skills'); return (await text('.insight-bar')).replace(/\n+/g, ' ') })
await test('Match', async () => { await go('match'); for (const x of ['Python', 'SQL', 'Airflow', 'Snowflake', 'AWS']) await named(x); await shoot('match'); await go('jobs'); await find('.match'); await shoot('scored') })
await test('A company page', async () => { await press('li.job h3 a'); await press('dialog .hero-company a'); await find('.company-facts'); await shoot('company'); return text('h1') })
await test('Pay', async () => { await go('pay'); await shoot('pay'); return text('.pay-answer') })
await test('Settings, dark and light', async () => { await go('settings'); await shoot('settings'); await named('Dark'); await go(''); await shoot('today-dark'); check(await js('return getComputedStyle(document.documentElement).backgroundColor') === 'rgb(0, 0, 0)', 'not dark'); await go('settings'); await named('Automatic') })
await test('Sources', async () => { await go('sources'); await shoot('sources'); return (await text('.health')).replace(/\n+/g, ' ') })
await test('Speed', async () => js('const t = performance.getEntriesByType("navigation")[0]; return `page ${Math.round(t.domContentLoadedEventEnd)} ms, list ${Math.round(performance.getEntriesByType("resource").find((r) => r.name.includes("jobs.json"))?.duration)} ms`'))
console.log(`SUMMARY [safari-${KIND}] ${n - bad} of ${n} passed`)
await call('DELETE', s).catch(() => {}); driver.kill(); process.exit(0)
