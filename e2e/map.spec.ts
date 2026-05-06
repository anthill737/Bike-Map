import { test, expect } from '@playwright/test'

/**
 * Supabase auth-js v2 derives the localStorage key from the project URL hostname:
 *   sb-{hostname.split('.')[0]}-auth-token
 * For VITE_SUPABASE_URL=https://review-fake.supabase.co → "sb-review-fake-auth-token"
 */
const SUPABASE_STORAGE_KEY = 'sb-review-fake-auth-token'

/**
 * Minimal valid MapLibre GL style. Returned instead of the real tile-server style
 * so the map loads instantly without any external network calls during CI.
 */
const MINIMAL_MAP_STYLE = JSON.stringify({
  version: 8,
  name: 'test',
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f0f0f0' } }],
})

/**
 * Two amenities over Chicago (the map's default center): one Bathroom, one Water Station.
 */
const OVERPASS_RESPONSE = JSON.stringify({
  elements: [
    { type: 'node', id: 1, lat: 41.8781, lon: -87.6298, tags: { amenity: 'toilets' } },
    { type: 'node', id: 2, lat: 41.879, lon: -87.631, tags: { amenity: 'drinking_water' } },
  ],
})

test.beforeEach(async ({ page }) => {
  // Serve a minimal style so the map loads without fetching real tiles.
  await page.route('**/tiles.openfreemap.org/**', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: MINIMAL_MAP_STYLE })
  )

  // Mock all Supabase API calls — RPC invite check, OTP sign-in, token refresh.
  await page.route('**/review-fake.supabase.co/**', route => {
    const url = route.request().url()
    if (url.includes('/auth/v1/otp')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
    }
    if (url.includes('/rpc/check_invite_status')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: 'true' })
    }
    if (url.includes('/auth/v1/token')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  })

  // Return two amenities near Chicago so we can assert icons loaded.
  await page.route('**/overpass-api.de/**', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: OVERPASS_RESPONSE })
  )
})

test('sign-in flow completes and at least one Amenity icon appears on the map', async ({ page }) => {
  // ── AC 1: navigate to the app, submit an invited email, reach the map view ──

  // 1. Load the app with no active session — sign-in page must appear.
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Bike Map' })).toBeVisible()
  await expect(page.locator('input[type="email"]')).toBeVisible()

  // 2. Submit an invited email address.
  await page.fill('input[type="email"]', 'anthonyhill737@gmail.com')
  await page.click('button[type="submit"]')

  // 3. Sign-in link sent — the app should show the confirmation message.
  await expect(page.getByText('Check your email for a sign-in link.')).toBeVisible()

  // 4. Simulate the magic-link callback by injecting a valid-looking session
  //    into localStorage. Supabase JS v2 reads the session from localStorage on
  //    startup; a far-future expires_at prevents an automatic token refresh call.
  await page.evaluate((storageKey) => {
    const encode = (obj: unknown) =>
      btoa(JSON.stringify(obj))
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')

    // Build a syntactically valid JWT (Supabase JS decodes the payload client-side
    // to read exp; the signature is not verified locally).
    const fakeJwt = [
      encode({ alg: 'HS256', typ: 'JWT' }),
      encode({
        sub: 'dev-user',
        email: 'anthonyhill737@gmail.com',
        role: 'authenticated',
        iss: 'supabase',
        exp: 9999999999,
        iat: 1700000000,
      }),
      'fake-sig',
    ].join('.')

    localStorage.setItem(
      storageKey,
      JSON.stringify({
        access_token: fakeJwt,
        refresh_token: 'fake-refresh-token',
        expires_in: 3600,
        expires_at: 9999999999,
        token_type: 'bearer',
        user: {
          id: 'dev-user',
          email: 'anthonyhill737@gmail.com',
          role: 'authenticated',
          aud: 'authenticated',
        },
      })
    )
  }, SUPABASE_STORAGE_KEY)

  // 5. Reload — the app reads the injected session and renders the map view.
  await page.goto('/')

  // 6. Authenticated map view is visible (AC 1 satisfied).
  await expect(page.locator('.map-view')).toBeVisible()
  await expect(page.locator('.map-container')).toBeVisible()

  // ── AC 2: wait for Overpass data; then pan and assert Amenity icon in DOM ──

  // 7. Wait for MapView to receive the mocked Overpass response and stamp
  //    data-amenity-count on the container. This is the same signal used in the
  //    golden-path E2E: polling the DOM attribute is more reliable than
  //    waitForResponse when requests are fulfilled via page.route() mocks.
  await expect(page.locator('.map-container')).toHaveAttribute(
    'data-amenity-count',
    /^[1-9]/,
    { timeout: 15_000 }
  )

  // 8. Pan the map over Chicago.
  const box = await page.locator('.map-container').boundingBox()
  if (box) {
    const cx = box.x + box.width / 2
    const cy = box.y + box.height / 2
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx + 100, cy + 60, { steps: 10 })
    await page.mouse.up()
  }

  // 9. Assert at least one Amenity icon is present.
  //    MapLibre renders circle layers on a WebGL canvas — individual icon elements
  //    are not in the DOM. The data-amenity-count attribute on the map container
  //    is updated by MapView after each successful Overpass load and serves as the
  //    testable DOM signal.
  await expect(page.locator('.map-container')).toHaveAttribute(
    'data-amenity-count',
    /^[1-9]/,
    { timeout: 10_000 }
  )
})
