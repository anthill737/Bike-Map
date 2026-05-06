import { test, expect, Page } from '@playwright/test'

/**
 * Supabase auth-js v2 derives the localStorage key from the project URL hostname:
 *   sb-{hostname.split('.')[0]}-auth-token
 * For VITE_SUPABASE_URL=https://review-fake.supabase.co → "sb-review-fake-auth-token"
 */
const SUPABASE_STORAGE_KEY = 'sb-review-fake-auth-token'
const TEST_EMAIL = 'anthonyhill737@gmail.com'

const MINIMAL_MAP_STYLE = JSON.stringify({
  version: 8,
  name: 'test',
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f0f0f0' } }],
})

/** Two amenities near the map's default Chicago center. */
const OVERPASS_RESPONSE = JSON.stringify({
  elements: [
    { type: 'node', id: 1, lat: 41.8781, lon: -87.6298, tags: { amenity: 'toilets' } },
    { type: 'node', id: 2, lat: 41.879, lon: -87.631, tags: { amenity: 'drinking_water' } },
  ],
})

/**
 * OSRM-format route response (graphhopper.ts uses the OSRM public demo server).
 * Mocked to return instantly for any coordinate pair.
 */
const OSRM_ROUTE_RESPONSE = JSON.stringify({
  code: 'Ok',
  routes: [
    {
      distance: 5_432,
      duration: 1_320,
      geometry: {
        type: 'LineString',
        coordinates: [
          [-87.634, 41.878],
          [-87.630, 41.880],
          [-87.626, 41.883],
        ],
      },
    },
  ],
})

const MOCK_SAVED_ROUTE = {
  id: 'golden-path-route-1',
  name: 'Golden Path Test Route',
  creator_email: TEST_EMAIL,
  created_at: new Date().toISOString(),
  start_point: { lat: 41.875, lng: -87.638, label: '41.87500, -87.63800' },
  end_point: { lat: 41.882, lng: -87.622, label: '41.88200, -87.62200' },
  waypoints: [] as unknown[],
  group_id: 'default-group',
}

/** Injects a syntactically valid fake JWT session into localStorage. */
async function injectSession(page: Page, email: string): Promise<void> {
  await page.evaluate(
    ([storageKey, userEmail]: [string, string]) => {
      const encode = (obj: unknown) =>
        btoa(JSON.stringify(obj))
          .replace(/=/g, '')
          .replace(/\+/g, '-')
          .replace(/\//g, '_')

      const fakeJwt = [
        encode({ alg: 'HS256', typ: 'JWT' }),
        encode({
          sub: 'dev-user',
          email: userEmail,
          role: 'authenticated',
          iss: 'supabase',
          exp: 9_999_999_999,
          iat: 1_700_000_000,
        }),
        'fake-sig',
      ].join('.')

      localStorage.setItem(
        storageKey,
        JSON.stringify({
          access_token: fakeJwt,
          refresh_token: 'fake-refresh-token',
          expires_in: 3_600,
          expires_at: 9_999_999_999,
          token_type: 'bearer',
          user: {
            id: 'dev-user',
            email: userEmail,
            role: 'authenticated',
            aud: 'authenticated',
          },
        })
      )
    },
    [SUPABASE_STORAGE_KEY, email] as [string, string]
  )
}

test(
  'golden path: sign in → plan route → add amenity → save → sign out → sign in → reload',
  async ({ page }) => {
    // Mutable closure: empty until the save POST succeeds; subsequent GETs return it.
    let savedRoutes: unknown[] = []

    // ── Mocks (registered before any goto so they apply from the first request) ──

    await page.route('**/tiles.openfreemap.org/**', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: MINIMAL_MAP_STYLE })
    )

    await page.route('**/review-fake.supabase.co/**', route => {
      const url = route.request().url()
      const method = route.request().method()

      // Auth endpoints — OTP, sign-out, token refresh.
      if (
        url.includes('/auth/v1/otp') ||
        url.includes('/auth/v1/logout') ||
        url.includes('/auth/v1/token')
      ) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
      }

      // Invite check RPC — return truthy so the app proceeds past the invite gate.
      if (url.includes('/rpc/check_invite_status')) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: 'true' })
      }

      // Routes table — stateful: POST populates savedRoutes; GET returns it.
      if (url.includes('/rest/v1/routes')) {
        if (method === 'POST') {
          savedRoutes = [MOCK_SAVED_ROUTE]
          return route.fulfill({
            status: 201,
            contentType: 'application/json',
            body: JSON.stringify(MOCK_SAVED_ROUTE),
          })
        }
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(savedRoutes),
        })
      }

      // Everything else (group_amenities, reports, invites, etc.) → empty collection.
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    })

    await page.route('**/overpass-api.de/**', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: OVERPASS_RESPONSE })
    )

    await page.route('**/router.project-osrm.org/**', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: OSRM_ROUTE_RESPONSE })
    )

    // ── AC 1: Sign in ────────────────────────────────────────────────────────

    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Bike Map' })).toBeVisible()
    await expect(page.locator('input[type="email"]')).toBeVisible()

    await page.fill('input[type="email"]', TEST_EMAIL)
    await page.click('button[type="submit"]')
    await expect(page.getByText('Check your email for a sign-in link.')).toBeVisible()

    // Simulate the magic-link callback by injecting a session, then reload.
    await injectSession(page, TEST_EMAIL)
    await page.goto('/')

    await expect(page.locator('.map-view')).toBeVisible()
    await expect(page.locator('.map-container')).toBeVisible()

    // ── AC 2a: Plan a Route ──────────────────────────────────────────────────

    // Wait until the Overpass response has been applied (data-amenity-count is set).
    // This also guarantees MapLibre has fully initialised sources and layers.
    await expect(page.locator('.map-container')).toHaveAttribute(
      'data-amenity-count',
      /^[1-9]/,
      { timeout: 15_000 }
    )

    // Measure the canvas so we can click at deliberate pixel positions.
    const box = await page.locator('.map-container').boundingBox()
    expect(box).not.toBeNull()
    const { x, y, width, height } = box!

    // The layout has overlay panels that capture clicks:
    //   • Route Plan Panel:  position:absolute, left:10px, width:280px
    //     → occupies x ∈ [10, 290] of the map area
    //   • Saved Routes Panel: position:absolute, right:10px, width:240px
    //     → for a 1280px viewport, occupies x ∈ [1030, 1270]
    // Safe click zone (no panel overlay): x ∈ [290, 1030], i.e. ~23%–80% of 1280px.
    //
    // Place Start — 40% x, 15% y: upper-centre, well clear of both panels.
    await page.mouse.click(x + width * 0.4, y + height * 0.15)
    // Placement mode should advance from 'start' → 'end'.
    await expect(page.locator('[data-testid="route-mode-end"]')).toHaveAttribute(
      'aria-selected',
      'true',
      { timeout: 5_000 }
    )

    // Place End — 60% x, 85% y: lower-centre, clear of both panels.
    await page.mouse.click(x + width * 0.6, y + height * 0.85)

    // OSRM is called automatically once both points exist; wait for the summary panel.
    await expect(page.locator('[data-testid="route-summary"]')).toBeVisible({ timeout: 15_000 })

    // ── AC 2b: Add Amenity as Waypoint — assert Detour Distance label ─────────

    // Amenity 1 is at DEFAULT_CENTER (lon −87.6298, lat 41.8781) = the canvas centre.
    // Allow MapLibre an extra render cycle so queryRenderedFeatures can find the feature.
    await page.waitForTimeout(800)

    const cx = x + width / 2
    const cy = y + height / 2

    // Click the amenity circle. Retry up to 6 times: in headless WebGL the picking
    // framebuffer may need an extra frame before the feature becomes queryable.
    // If the click misses the feature, a waypoint is placed instead — the loop
    // removes it and tries again with a longer wait.
    let popupVisible = false
    for (let attempt = 0; attempt < 6 && !popupVisible; attempt++) {
      await page.mouse.click(cx, cy)
      try {
        await expect(page.locator('[data-testid="popup-add-route-btn"]')).toBeVisible({
          timeout: 1_500,
        })
        popupVisible = true
      } catch {
        // A waypoint was placed instead of the popup appearing — clean it up.
        const removeBtn = page.locator('[data-testid="route-remove-waypoint-0"]')
        if (await removeBtn.isVisible()) {
          await removeBtn.click()
        }
        await page.waitForTimeout(500 * (attempt + 1))
      }
    }
    expect(
      popupVisible,
      '"Add to route" button in amenity popup did not appear after retries'
    ).toBe(true)

    await page.click('[data-testid="popup-add-route-btn"]')

    // Routing re-runs with the added waypoint; detour row appears once result arrives.
    await expect(page.locator('[data-testid="route-detour"]')).toBeVisible({ timeout: 10_000 })

    // ── AC 3a: Save the Route ────────────────────────────────────────────────

    await page.click('[data-testid="route-save-btn"]')
    await expect(page.locator('[data-testid="save-dialog"]')).toBeVisible()
    await page.fill('[data-testid="save-route-name-input"]', 'Golden Path Test Route')
    await page.click('[data-testid="save-dialog-confirm"]')

    // Dialog closes on success; saved route appears in the panel.
    await expect(page.locator('[data-testid="save-dialog"]')).not.toBeVisible({ timeout: 10_000 })
    await expect(page.locator('[data-testid="saved-routes-list"]')).toBeVisible({
      timeout: 10_000,
    })
    await expect(page.locator('.saved-route-name').first()).toContainText('Golden Path', {
      timeout: 10_000,
    })

    // ── AC 3b: Sign out ──────────────────────────────────────────────────────

    await page.click('button:has-text("Sign out")')
    await expect(page.locator('input[type="email"]')).toBeVisible({ timeout: 10_000 })

    // ── AC 3c: Sign back in ──────────────────────────────────────────────────

    await page.fill('input[type="email"]', TEST_EMAIL)
    await page.click('button[type="submit"]')
    await expect(page.getByText('Check your email for a sign-in link.')).toBeVisible()

    await injectSession(page, TEST_EMAIL)
    await page.goto('/')
    await expect(page.locator('.map-view')).toBeVisible()

    // ── AC 3d: Reload saved Route — assert polyline and summary reappear ──────

    // GET /rest/v1/routes now returns [MOCK_SAVED_ROUTE] (set by the POST mock above).
    await expect(page.locator('[data-testid="saved-routes-list"]')).toBeVisible({
      timeout: 15_000,
    })
    await expect(page.locator('.saved-route-name').first()).toContainText('Golden Path', {
      timeout: 10_000,
    })

    // Load the route — OSRM is re-called with the saved route's start/end points.
    await page.locator('.saved-route-load-btn').first().click()

    // Route summary confirms routing completed; the polyline is drawn on the WebGL canvas.
    await expect(page.locator('[data-testid="route-summary"]')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('[data-testid="route-summary-distance"]')).toContainText('mi', {
      timeout: 5_000,
    })
  }
)
