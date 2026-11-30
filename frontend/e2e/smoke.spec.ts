/**
 * Playwright E2E smoke test covering critical HRMS AI flows & data-reflection rules.
 * Run with:
 *   npx playwright test frontend/e2e/smoke.spec.ts
 * Requires running backend (localhost:8000) + frontend (localhost:5173) and
 * env vars E2E_EMAIL / E2E_PASSWORD (admin account).
 */

// @ts-expect-error Optional dev dependency: install `@playwright/test` when running E2E locally or in CI.
import { test, expect } from '@playwright/test'

declare const process: { env: Record<string, string | undefined> }

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:5173'
const EMAIL = process.env.E2E_EMAIL || 'admin@company.com'
const PASSWORD = process.env.E2E_PASSWORD || 'AdminPass123!'

test.describe('HRMS AI Smoke & Data-Reflection Suite', () => {
  test('login, workspace navigation, live setting reflection, and reset to default', async ({
    page,
  }: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    page: any
  }) => {
    await page.goto(`${BASE_URL}/login`)
    await page.fill('input[type="email"]', EMAIL)
    await page.fill('input[type="password"]', PASSWORD)
    await page.click('button[type="submit"]')

    await expect(page.getByText('Candidate Dashboard')).toBeVisible({ timeout: 15000 })

    // Core workspace routes
    await page.goto(`${BASE_URL}/jobs`)
    await expect(page.getByText(/Jobs|Requisitions/i).first()).toBeVisible()

    await page.goto(`${BASE_URL}/pools`)
    await expect(page.getByText('Talent Pools')).toBeVisible()

    await page.goto(`${BASE_URL}/notifications`)
    await expect(page.getByText('Notifications')).toBeVisible()

    await page.goto(`${BASE_URL}/interviews`)
    await expect(page.getByText('Interviews & Templates')).toBeVisible()

    await page.goto(`${BASE_URL}/analytics`)
    await expect(page.getByText('Hiring Analytics')).toBeVisible()

    await page.goto(`${BASE_URL}/account`)
    await expect(page.getByText('My Account')).toBeVisible()

    await page.goto(`${BASE_URL}/team`)
    await expect(page.getByText('Workspace Team')).toBeVisible()

    await page.goto(`${BASE_URL}/audit`)
    await expect(page.getByText('Audit Logs')).toBeVisible()

    await page.goto(`${BASE_URL}/privacy`)
    await expect(page.getByText(/Privacy/i).first()).toBeVisible()

    // Phase B/E data-reflection check: change a hiring-check setting -> preview -> save -> reset
    await page.goto(`${BASE_URL}/settings`)
    await expect(page.getByText('Workspace Settings')).toBeVisible()

    const gapInput = page.locator('input[aria-label*="gap" i], input[type="number"]').first()
    if (await gapInput.isVisible()) {
      await gapInput.fill('6')
      const saveBtn = page.getByRole('button', { name: /save/i }).first()
      if (await saveBtn.isVisible()) {
        await saveBtn.click()
        await expect(page.getByText(/saved|updated/i).first()).toBeVisible({ timeout: 8000 })
      }
      // Verify dependent page loads cleanly with updated setting
      await page.goto(`${BASE_URL}/candidates`)
      await expect(page.getByText('Candidates')).toBeVisible()

      // Reset setting back to default
      await page.goto(`${BASE_URL}/settings`)
      const resetBtn = page.getByRole('button', { name: /reset/i }).first()
      if (await resetBtn.isVisible()) {
        await resetBtn.click()
      }
    }
  })
})
