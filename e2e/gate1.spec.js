// Gate 1 evidence: the two redesigned sample screens against the real local backend.
// Run with STEW_BASE_URL pointing at the redesigned build; shots go to docs/redesign/gate1/.
import { test } from '@playwright/test'
import { loginAs, shot, restock, clearRateLimits, apiLogin, createPaidOrder, pickMeal, axe, watch, save } from './lib.js'

process.env.STEW_SHOT_DIR = process.env.STEW_SHOT_DIR || 'docs/redesign/gate1'

test.beforeAll(async () => {
  clearRateLimits()
  await restock()
  const cust = await apiLogin('customer')
  await createPaidOrder(cust.token, { vendorId: 'v1', meals: [await pickMeal('v1', 0)] })
  await createPaidOrder(cust.token, { vendorId: 'v1', meals: [await pickMeal('v1', 1)] })
})

for (const theme of ['light', 'dark']) {
  for (const [name, role, url] of [
    ['c-discover', 'customer', '/app/discover'],
    ['v-dashboard', 'vendor', '/app/vendor'],
  ]) {
    test(`after ${name} ${theme}`, async ({ page }, info) => {
      test.skip(info.project.name === 'small')
      const w = watch(page)
      await page.addInitScript((t) => localStorage.setItem('stew.theme', t), theme)
      await loginAs(page, role, null)
      await page.goto(url)
      await page.waitForLoadState('networkidle').catch(() => {})
      await page.waitForTimeout(600)
      const v = await axe(page)
      await shot(page, `after-${name}.${info.project.name}.${theme}`)
      await shot(page, `after-${name}.${info.project.name}.${theme}.viewport`, { full: false })
      save(`docs/redesign/gate1/axe-${name}.${info.project.name}.${theme}.json`, { violations: v, consoleErrors: w.errors, csp: w.csp })
    })
  }
}
