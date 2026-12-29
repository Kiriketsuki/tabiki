import { readSharing } from '@test/helpers/access-groups'
import { expect, test, type Page, type Route } from '@playwright/test'
import { expectNoFault } from '@test/helpers/accessibility'
import {
  buildSite,
  importSample,
  serveSite,
  SITE,
} from '@test/helpers/built-site'

// The built app, the real database and a made-up Firestore. The rules have their own
// tests in tests/share.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': '*',
}

interface Fields {
  readonly v: { readonly integerValue: string }
  readonly state: { readonly stringValue: string }
  readonly body?: { readonly bytesValue: string }
}

let site = ''

test.use({
  serviceWorkers: 'block',
  viewport: { width: 390, height: 844 },
  hasTouch: true,
})
test.describe.configure({ timeout: 60_000 })

test.beforeAll(async ({}, testInfo) => {
  test.setTimeout(120_000)
  site = testInfo.outputPath('site')
  await buildSite(site, {
    VITE_FIREBASE_PROJECT_ID: 'demo-tabiki',
    VITE_FIREBASE_API_KEY: 'made-up',
  })
})

async function openApp(page: Page) {
  const documents = new Map<string, Fields>()
  const server = {
    losesNextAnswer: false,
    documents,
    writes: 0,
    /** A renewal of the sign-in waits for this. */
    renewal: Promise.resolve(),
    renewals: 0,
  }

  const answer = (route: Route, status: number, json: unknown) =>
    route.fulfill({ status, headers: CORS, json })

  const firestore = (route: Route): Promise<void> => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1)!
    const old = documents.get(id)
    if (route.request().method() === 'GET') {
      return old
        ? answer(route, 200, { fields: old })
        : answer(route, 404, { error: { code: 404 } })
    }
    const { fields } = route.request().postDataJSON() as { fields: Fields }
    const isNext =
      Number(fields.v.integerValue) === Number(old?.v.integerValue ?? 0) + 1
    if (!isNext) return answer(route, 403, { error: { code: 403 } })
    documents.set(id, fields)
    server.writes += 1
    if (server.losesNextAnswer) {
      server.losesNextAnswer = false
      return route.abort()
    }
    return answer(route, 200, { fields })
  }

  // All windows of the browser use this server.
  await page.context().route(/^https:/, async (route) => {
    const { origin, hostname } = new URL(route.request().url())
    if (origin === SITE) return serveSite(route, site)
    if (hostname === 'firestore.googleapis.com') return firestore(route)
    if (hostname === 'identitytoolkit.googleapis.com') {
      return answer(route, 200, {
        localId: 'planner',
        idToken: 'id',
        refreshToken: 'refresh',
        expiresIn: '3600',
      })
    }
    if (hostname === 'securetoken.googleapis.com') {
      server.renewals += 1
      await server.renewal
      return answer(route, 200, {
        user_id: 'planner',
        id_token: 'id',
        refresh_token: 'refresh',
        expires_in: '3600',
      })
    }
    return route.abort()
  })
  await importSample(page)
  await page.getByRole('link', { name: /Share with your group/ }).tap()
  return server
}

async function signIn(page: Page): Promise<void> {
  await page.getByLabel('Email').fill('planner@example.com')
  await page.getByLabel('Password').fill('made-up-password')
  await page.getByRole('button', { name: 'Sign in' }).tap()
}

const link = (page: Page) => page.getByLabel('Link to the trip').inputValue()

test('the planner publishes, gets a link, publishes a change and stops', async ({
  page,
}) => {
  test.setTimeout(420_000)
  const server = await openApp(page)
  await expect(page.getByLabel('Email')).toBeVisible()
  await expectNoFault(page, 'share screen, sign-in')
  await readSharing(page, 'share-join')
  await signIn(page)
  await expect(
    page.getByRole('button', { name: 'Publish the trip' }),
  ).toBeEnabled()
  await expectNoFault(page, 'share screen, before the first publish')
  await readSharing(page, 'share-choices')
  await page.getByRole('button', { name: 'Publish the trip' }).tap()
  await expect(page.getByText('The trip has no changes')).toBeVisible()
  await expectNoFault(page, 'share screen, published')
  await readSharing(page, 'share-live')
  const first = await link(page)
  expect(first).toMatch(/^https:\/\/tabiki\.example\/s#[\w-]{43}$/)

  // The server gets no part of the secret and no text of the trip.
  const stored = JSON.stringify([...server.documents])
  expect(stored).not.toContain(first.split('#')[1])
  expect(stored).not.toContain('Portugal')

  // The link and the sign-in stay after a reload.
  await page.reload()
  await expect(page.getByLabel('Link to the trip')).toHaveValue(first)

  server.losesNextAnswer = true
  await page.getByRole('switch', { name: 'Costs' }).tap()
  await expect(page.getByText('Not published yet')).toBeVisible()
  await readSharing(page, 'share-pending')
  await page.getByRole('button', { name: 'Publish changes' }).tap()
  await expect(page.getByText('The trip has no changes')).toBeVisible()
  expect(server.writes).toBe(2)
  expect(await link(page)).toBe(first)

  // The trip page shows the state, also for a change that the group does not see.
  const row = page.getByRole('link', { name: /Share with your group/ })
  await page.getByRole('link', { name: 'Back to the trip' }).tap()
  await expect(row).toContainText('Published')
  await row.tap()
  await page.getByRole('switch', { name: 'Notes' }).tap()
  await expect(page.getByText('Not published yet')).toBeVisible()
  await page.getByRole('link', { name: 'Back to the trip' }).tap()
  await expect(row).toContainText('Not published yet')
  await row.tap()

  await page.getByRole('button', { name: 'Stop sharing…' }).tap()
  await readSharing(page, 'share-stop')
  await page.getByRole('button', { name: 'Stop the link now' }).tap()
  await expect(page.getByText('You stopped this link.')).toBeVisible()
  await readSharing(page, 'share-over')
  const [stopped] = server.documents.values()
  expect(stopped.state.stringValue).toBe('stopped')
  expect(stopped.body).toBeUndefined()

  // A new link is a second document. The old one stays as it is.
  await page.getByRole('button', { name: 'Make a new link' }).tap()
  await expect(page.getByText('Only you can see this trip.')).toBeVisible()
  // The notes are on, and the new link can go to other people. The app asks again.
  await readSharing(page, 'share-lines')
  await page.getByRole('checkbox', { name: /Share these lines/ }).check()
  await page.getByRole('button', { name: 'Publish the trip' }).tap()
  await expect(page.getByText('The trip has no changes')).toBeVisible()
  expect(await link(page)).not.toBe(first)
  const states = [...server.documents.values()].map(
    ({ state }) => state.stringValue,
  )
  expect(states).toEqual(['stopped', 'live'])
})

test('the question names the people who will see the trip', async ({
  page,
  browserName,
}) => {
  const server = await openApp(page)
  await signIn(page)
  await page.getByRole('button', { name: 'Publish the trip' }).tap()
  await expect(page.getByLabel('Link to the trip')).toBeVisible()
  const [[id, fields]] = server.documents
  server.documents.set(id, {
    ...fields,
    v: { integerValue: '2' },
    body: { bytesValue: 'AQ==' },
  })
  await page.getByRole('switch', { name: 'Costs' }).tap()
  await page.getByRole('button', { name: 'Publish changes' }).tap()
  const question = page
    .getByRole('alert')
    .filter({ hasText: 'Another phone published' })
  await question.screenshot({ path: `pictures/replace-${browserName}.png` })
  await expect(question).toContainText(
    'If you replace it, everyone with this link will see this trip.',
  )
  await readSharing(page, 'share-keep')
  await question.getByRole('button', { name: 'Keep the newer version' }).tap()
  expect(server.writes).toBe(1)
})

test('two windows send only what the last act allows', async ({ page }) => {
  const server = await openApp(page)
  await signIn(page)
  const publish = (window: Page) =>
    window.getByRole('button', { name: 'Publish the trip' })
  await expect(publish(page)).toBeEnabled()

  // After a reload, a publish must first renew the sign-in.
  let release = () => {}
  server.renewal = new Promise((resolve) => {
    release = resolve
  })
  await page.reload()
  const second = await page.context().newPage()
  await second.goto(page.url())
  const costs = second.getByRole('switch', { name: 'Costs' })
  // The second window waits its turn for the database, and WebKit takes its time.
  await expect(costs).toBeEnabled({ timeout: 20_000 })

  await publish(page).tap()
  await expect.poll(() => server.renewals).toBeGreaterThan(0)
  // Each window has its own key and also sends what another window left. So both can
  // work on this publish at the same time, and the last act must still count.
  await second.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect.poll(() => server.renewals).toBeGreaterThan(1)
  await costs.tap()
  await expect(costs).toHaveAttribute('aria-checked', 'true')
  release()
  await expect(page.getByText('Only you can see this trip.')).toBeVisible()
  await expect(publish(page)).toBeEnabled()
  expect(server.writes).toBe(0)

  // Two taps at the same moment make one version after the other, or only one.
  await Promise.all([publish(page).tap(), publish(second).tap()])
  for (const window of [page, second]) {
    await window.bringToFront()
    await expect(window.getByText('The trip has no changes')).toBeVisible()
  }
  expect(await link(page)).toBe(await link(second))
  expect(server.documents.size).toBe(1)

  await second.getByRole('button', { name: 'Stop sharing…' }).tap()
  await second.getByRole('button', { name: 'Stop the link now' }).tap()
  await expect(second.getByText('You stopped this link.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('You stopped this link.')).toBeVisible()
})

test('the delete of one trip ends its link', async ({ page }) => {
  const server = await openApp(page)
  const askToDelete = async () => {
    await page.getByRole('link', { name: 'Back to the trip' }).tap()
    await page.getByRole('button', { name: 'Edit Portugal Sample' }).tap()
    await page.getByRole('button', { name: 'Delete trip' }).tap()
    await expect(page.getByText('You cannot undo this.')).toBeVisible()
  }
  const sentence = page.getByText('The link for your group ends too.')
  await askToDelete()
  await expect(sentence).toHaveCount(0)
  await page.getByRole('button', { name: 'Keep trip' }).tap()

  await page.goto(`${SITE}/trips/portugal-sample/share`)
  await signIn(page)
  await page.getByRole('button', { name: 'Publish the trip' }).tap()
  await expect(page.getByText('The trip has no changes')).toBeVisible()

  // Nobody can end the link without a sign-in, and a deleted trip has no page for it.
  await page.getByRole('button', { name: 'Sign out' }).tap()
  await expect(page.getByLabel('Email')).toBeVisible()
  await askToDelete()
  const warning = page.getByText('Only planner@example.com can end it.')
  await expect(warning).toBeVisible()
  await expect(sentence).toHaveCount(0)
  await page.getByRole('button', { name: 'Keep trip' }).tap()

  await page.goto(`${SITE}/trips/portugal-sample/share`)
  await signIn(page)
  await askToDelete()
  await expect(sentence).toBeVisible()
  await page.getByRole('button', { name: 'Delete trip' }).tap()
  await expect
    .poll(() => [...server.documents.values()][0].state.stringValue)
    .toBe('stopped')
})

test('the delete of all trips stops the link and restarts a second window', async ({
  page,
}) => {
  const server = await openApp(page)
  await signIn(page)
  await page.getByRole('button', { name: 'Publish the trip' }).tap()
  await expect(page.getByText('The trip has no changes')).toBeVisible()
  const second = await page.context().newPage()
  await second.goto(page.url())
  await expect(second.getByLabel('Link to the trip')).toBeVisible({
    timeout: 20_000,
  })

  await page.goto(`${SITE}/settings`)
  const start = page.getByRole('button', { name: 'Delete all trips' })
  const question = page.getByRole('group', { name: 'Delete all trips?' })
  await start.tap()
  await expect(question).toBeInViewport({ ratio: 1 })
  // Each answer takes half of the width, as in the other questions.
  const section = page.locator('.settings__section').filter({ has: question })
  const [whole, part] = [
    await section.boundingBox(),
    await question.boundingBox(),
  ]
  expect(part!.width).toBeCloseTo(whole!.width, 0)
  await expect(
    question.getByRole('button', { name: 'Keep my trips' }),
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(question).toHaveCount(0)
  await start.tap()
  await expect(question).toContainText(
    'Your settings and your sign-in for sharing stay.',
  )
  const signOut = question.getByLabel('Sign out of sharing too')
  await expect(signOut).not.toBeChecked()
  await signOut.tap()
  await question.getByRole('button', { name: 'Delete all trips' }).tap()
  // An open window must not keep the old trips, because it could share them again.
  await expect(second.getByText('Tabiki cannot find this trip.')).toBeVisible({
    timeout: 20_000,
  })
  // The sign-in stopped the link first, and it went away after that.
  const [share] = server.documents.values()
  expect(share.state.stringValue).toBe('stopped')
  await expect
    .poll(() =>
      second.evaluate(() => localStorage.getItem('tabiki:planner-session')),
    )
    .toBeNull()
  await page.goto(`${SITE}/trips/portugal-sample/share`)
  await expect(page.getByText('Tabiki cannot find this trip.')).toBeVisible({
    timeout: 20_000,
  })
})

test('the screen fits a small phone and shows a waiting publish', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const server = await openApp(page)
  await page.emulateMedia({ colorScheme: 'dark' })
  await signIn(page)
  await page.route('https://firestore.googleapis.com/**', (route) =>
    route.abort(),
  )
  await page.getByRole('button', { name: 'Publish the trip' }).tap()
  await expect(
    page.getByText('did not confirm your last publish yet'),
  ).toBeVisible()
  expect(server.writes).toBe(0)

  const width = await page.evaluate(() => document.body.scrollWidth)
  expect(width).toBeLessThanOrEqual(320)
  const small = await page
    .locator('.share-view :is(button, a, input:not([type=checkbox]))')
    .evaluateAll((elements) =>
      elements
        .filter((element) => element.getBoundingClientRect().height < 44)
        .map((element) => element.textContent),
    )
  expect(small).toEqual([])
})
