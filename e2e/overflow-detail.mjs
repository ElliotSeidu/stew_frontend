// node e2e/overflow-detail.mjs <role> <path> : lists elements that stick out past the viewport at 320px
import { chromium } from '@playwright/test'
import { apiLogin } from './lib.js'
const [role, p] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'chrome' })
const page = await (await b.newContext({ viewport: { width: 320, height: 700 } })).newPage()
const base = process.env.STEW_BASE_URL || 'http://localhost:4173'
const s = await apiLogin(role); await page.goto(base + '/legal/terms')
await page.evaluate(([t, u]) => { localStorage.setItem('stew.token', t); localStorage.setItem('stew.me', JSON.stringify(u)) }, [s.token, s.user])
await page.goto(base + p); await page.waitForTimeout(2500)
const out = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && !e.closest('.overflow-x-auto,.no-scrollbar')).slice(0, 8).map((e) => `${e.tagName}.${String(e.className).slice(0, 70)} right=${Math.round(e.getBoundingClientRect().right)} "${(e.textContent || '').trim().slice(0, 30)}"`))
console.log(out.join('\n')); await b.close()
