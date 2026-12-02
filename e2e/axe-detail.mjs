// Print failing axe nodes for a route: node e2e/axe-detail.mjs <role|none> <path>
import { chromium } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { apiLogin } from './lib.js'
const [role, p] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'chrome' })
const page = await (await b.newContext({ viewport: { width: 375, height: 812 } })).newPage()
const base = process.env.STEW_BASE_URL || 'http://localhost:5173'
if (role !== 'none') { const s = await apiLogin(role); await page.goto(base + '/legal/terms'); await page.evaluate(([t, u]) => { localStorage.setItem('stew.token', t); localStorage.setItem('stew.me', JSON.stringify(u)) }, [s.token, s.user]) }
await page.goto(base + p); await page.waitForTimeout(2500)
const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
for (const v of r.violations) for (const n of v.nodes) console.log(v.id, v.impact, '|', n.html.slice(0, 160).replace(/\s+/g, ' '), '|', (n.any[0]?.message || '').slice(0, 120))
await b.close()
