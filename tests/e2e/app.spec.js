import { expect, test } from '@playwright/test'

async function signIn(page, email, password) {
  await page.goto('/login')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign In' }).click()
  await expect(page.getByRole('heading', { name: 'Operations Dashboard' })).toBeVisible()
}

test.describe('Learn O Bots Full-Stack E2E & PWA Verification', () => {
  test('Member sees read-only views, cannot access Staff operations, and can submit requests', async ({ page }) => {
    await signIn(page, 'member@learnobots.local', 'Member@1234')

    // Staff-only links must be hidden
    await expect(page.getByRole('link', { name: 'Check-Out' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Audit Log' })).toHaveCount(0)

    // Navigating directly to restricted route shows Access Restricted
    await page.goto('/operations/checkout')
    await expect(page.getByRole('heading', { name: 'Access Restricted' })).toBeVisible()

    // Submit a new request
    await page.goto('/requests')
    await page.getByRole('button', { name: 'New Request' }).click()
    await page.getByRole('button', { name: 'Request Item' }).click()
    await page.locator('#req-item').selectOption({ index: 1 })
    await page.locator('#req-qty').fill('2')
    await page.getByRole('button', { name: 'Submit Request' }).click()
    await expect(page.getByText('submitted for approval')).toBeVisible()
  })

  test('Staff check-out updates On-Hand / Allocated / Available and Project completion prompts resolution', async ({ page }) => {
    await signIn(page, 'staff@learnobots.local', 'Staff@1234')

    // Create a new project for clean E2E test
    await page.goto('/projects/new')
    await page.locator('#prj-title').fill('E2E Rover Build')
    await page.getByRole('button', { name: 'Create Project' }).click()
    await expect(page.getByRole('heading', { name: 'E2E Rover Build' })).toBeVisible()
    const projectUrl = page.url()

    // Add a new item with 10 units
    await page.goto('/inventory/new')
    await page.locator('#item-name').fill('E2E Stepper Motor')
    await page.locator('#item-category').fill('Actuators & Motors')
    await page.locator('#item-qty').fill('10')
    await page.getByRole('button', { name: 'Create Item' }).click()
    await expect(page.getByRole('heading', { name: 'E2E Stepper Motor' })).toBeVisible()
    const itemUrl = page.url()

    // Direct refresh on detail page must NOT 404
    await page.reload()
    await expect(page.getByRole('heading', { name: 'E2E Stepper Motor' })).toBeVisible()

    // Check out 3 of 10 motors
    await page.goto('/operations/checkout')
    await page.getByRole('button', { name: 'Bulk Item' }).click()
    const itemOpt = page.locator('select[aria-label="Select inventory item"] option', { hasText: 'E2E Stepper Motor' })
    const itemVal = await itemOpt.getAttribute('value')
    await page.locator('select[aria-label="Select inventory item"]').selectOption(itemVal)
    await page.locator('input[aria-label="Check-out quantity"]').fill('3')

    const prjOpt = page.locator('#co-project option', { hasText: 'E2E Rover Build' })
    const prjVal = await prjOpt.getAttribute('value')
    await page.locator('#co-project').selectOption(prjVal)
    await page.locator('#co-receiver').selectOption({ index: 1 })
    await page.getByRole('button', { name: 'Confirm Check-Out' }).click()

    await expect(page).toHaveURL(projectUrl)

    // Verify item detail shows On-hand 10, Allocated 3, Available 7
    await page.goto(itemUrl)
    const stockCards = page.locator('.grid.grid-cols-2.lg\\:grid-cols-5 > div')
    await expect(stockCards.nth(0)).toContainText('10')
    await expect(stockCards.nth(1)).toContainText('3')
    await expect(stockCards.nth(2)).toContainText('7')

    // Attempt to mark project Completed while motors are still assigned -> prompts resolution modal
    await page.goto(projectUrl)
    await page.getByRole('button', { name: 'Mark Completed' }).click()
    await expect(page.getByRole('heading', { name: 'Resolve Assigned Resources Before Completion' })).toBeVisible()
    await page.getByRole('button', { name: 'Confirm & Complete Project' }).click()
    await expect(page.getByText('project marked Completed')).toBeVisible()
  })

  test('QR Scanner manual lookup and PWA manifest/offline/reconnect/logout cache clearing', async ({ page, context }) => {
    await signIn(page, 'admin@learnobots.local', 'Admin@1234')

    // Verify manifest is reachable and valid
    const manifestRes = await page.request.get('/manifest.webmanifest')
    expect(manifestRes.status()).toBe(200)
    const manifest = await manifestRes.json()
    expect(manifest.name).toBe('Learn O Bots Kit & Inventory')

    // Verify QR scanner manual lookup opens Kit #1
    await page.getByRole('button', { name: 'Scan QR' }).click()
    await page.locator('#manual-qr-input').fill('KIT-0001')
    await page.getByRole('button', { name: 'Open' }).click()
    await expect(page.getByRole('heading', { name: /Line Follower Kit #1/ })).toBeVisible()

    // Navigate to Inventory to ensure cached data is populated
    await page.goto('/inventory')
    await expect(page.getByRole('link', { name: /DC Geared Motor 12V 300RPM/ })).toBeVisible()

    // Wait briefly for Service Worker registration & offline cache warm-up
    await page.waitForTimeout(800)

    // Switch browser to offline mode (Acceptance Tests 4 & 5)
    await context.setOffline(true)
    await page.evaluate(() => window.dispatchEvent(new Event('offline')))

    // Offline banner must appear with last updated time, and cached items remain visible
    const offlineBanner = page.getByTestId('offline-banner')
    await expect(offlineBanner).toBeVisible()
    await expect(offlineBanner).toContainText('No internet connection')
    await expect(offlineBanner).toContainText('Last updated:')
    await expect(page.getByRole('link', { name: /DC Geared Motor 12V 300RPM/ })).toBeVisible()

    // Reconnect (Acceptance Test 5)
    const refreshed = page.waitForResponse(res => res.url().endsWith('/api/dashboard') && res.ok())
    await context.setOffline(false)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(offlineBanner).toBeHidden()
    await refreshed
    await expect(page.getByText('Connection restored.', { exact: false })).toHaveCount(1)

    // Logout clears cached data cleanly
    await page.getByRole('button', { name: 'Sign Out' }).click()
    await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible()
    const cachedKeysRemaining = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith('lob_offline_v1'))
    )
    expect(cachedKeysRemaining.length).toBe(0)
  })

  test('Responsive mobile layout has no horizontal overflow and mobile nav opens cleanly', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await signIn(page, 'admin@learnobots.local', 'Admin@1234')

    await page.goto('/inventory')
    await expect(page.getByRole('heading', { name: 'Inventory' })).toBeVisible()

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(overflow).toBe(false)

    // Open mobile navigation drawer
    await page.getByRole('button', { name: 'Open navigation menu' }).click()
    await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible()
  })
})

test('Bottom navigation, stock filters, QR lookup and desktop breakpoint', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await signIn(page, 'staff@learnobots.local', 'Staff@1234')
  const nav = page.getByRole('navigation', { name: 'Quick navigation' })
  await expect(nav.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
  await nav.getByRole('link', { name: 'Inventory' }).click()
  await expect(nav.getByRole('link', { name: 'Inventory' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('button', { name: /Filters & sort/ }).click()
  await page.getByLabel('Filter by category').selectOption('Sensors')
  await expect(page.getByRole('link', { name: /HC-SR04/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /DC Geared/ })).toHaveCount(0)
  await nav.getByRole('button', { name: 'Scan QR' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Close dialog' }).click()
  for (const name of ['Kits', 'Requests', 'Home']) {
    const link = nav.getByRole('link', { name })
    await link.click()
    await expect(link).toHaveAttribute('aria-current', 'page')
    await expect(page.locator('main h1')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  }
  await page.setViewportSize({ width: 1024, height: 800 })
  await expect(nav).toBeHidden()
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
})

test('Install card uses a one-shot browser prompt and remembers dismissal', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, 'member@learnobots.local', 'Member@1234')
  const offer = () => page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true })
    event.prompt = async () => { window.promptCalls = (window.promptCalls || 0) + 1 }
    event.userChoice = Promise.resolve({ outcome: 'dismissed' })
    window.dispatchEvent(event)
  })
  await offer()
  const card = page.getByLabel('Install Learn O Bots')
  await expect(card).toBeVisible({ timeout: 8000 })
  await card.getByRole('button', { name: 'Install app' }).click()
  expect(await page.evaluate(() => window.promptCalls)).toBe(1)
  await expect(card).toBeHidden()
  await page.reload()
  await expect(page.locator('main h1')).toBeVisible()
  await offer()
  await page.waitForTimeout(4200)
  await expect(card).toBeHidden()
})
