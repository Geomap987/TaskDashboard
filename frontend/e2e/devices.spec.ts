import { expect, test, type Page } from '@playwright/test'

const ACCESS_CODE = 'family test access code'

async function signIn(page: Page) {
  await page.goto('/')
  await page.getByLabel('Family access code').fill(ACCESS_CODE)
  await page.getByRole('button', { name: 'Open board' }).click()
  await expect(
    page.getByRole('heading', { name: 'One step at a time!' }),
  ).toBeVisible()
}

async function openDevices(page: Page) {
  await page.getByRole('button', { name: 'Signed-in devices' }).click()
  const dialog = page.getByRole('dialog', { name: 'Signed-in devices' })
  await expect(dialog).toBeVisible()
  return dialog
}

test('lists devices, signs out one, then signs out all others', async ({
  browser,
}) => {
  const contexts = await Promise.all([
    browser.newContext(),
    browser.newContext(),
    browser.newContext(),
  ])
  const [laptop, phone, tablet] = contexts
  const laptopPage = await laptop!.newPage()
  const phonePage = await phone!.newPage()
  const tabletPage = await tablet!.newPage()

  try {
    await signIn(laptopPage)
    await signIn(phonePage)
    await signIn(tabletPage)

    const dialog = await openDevices(laptopPage)
    await expect(dialog.getByText('This device')).toHaveCount(1)
    const signOutButtons = dialog.getByRole('button', {
      name: /^Sign out .+, active/,
    })
    await expect(signOutButtons.first()).toBeVisible()
    expect(await signOutButtons.count()).toBeGreaterThanOrEqual(2)

    // Sign out one device: exactly one of the other two loses access.
    const before = await signOutButtons.count()
    await signOutButtons.first().click()
    await expect(signOutButtons).toHaveCount(before - 1)

    // Sign out everything else: both other browsers return to sign-in.
    await dialog.getByRole('button', { name: 'Sign out other devices' }).click()
    await expect(signOutButtons).toHaveCount(0)
    await expect(
      dialog.getByRole('button', { name: 'Sign out other devices' }),
    ).toBeDisabled()

    for (const page of [phonePage, tabletPage]) {
      await expect(
        page.getByRole('heading', { name: 'Open the Family Board' }),
      ).toBeVisible({ timeout: 20_000 })
    }

    // The device that did the signing out stays signed in, even after refresh.
    await dialog.getByRole('button', { name: 'Done' }).click()
    await laptopPage.reload()
    await expect(
      laptopPage.getByRole('heading', { name: 'One step at a time!' }),
    ).toBeVisible()
  } finally {
    await Promise.all(contexts.map((context) => context.close()))
  }
})

test('a device can be signed out remotely while it is viewing the board', async ({
  browser,
}) => {
  const firstContext = await browser.newContext()
  const secondContext = await browser.newContext()
  const firstPage = await firstContext.newPage()
  const secondPage = await secondContext.newPage()

  try {
    await signIn(firstPage)
    await signIn(secondPage)

    const dialog = await openDevices(firstPage)
    await dialog
      .getByRole('button', { name: /^Sign out .+, active/ })
      .first()
      .click()

    await expect(
      secondPage.getByRole('heading', { name: 'Open the Family Board' }),
    ).toBeVisible({ timeout: 20_000 })
    await expect(
      secondPage.getByText('Your session ended. Enter the family access code again.'),
    ).toBeVisible()
  } finally {
    await firstContext.close()
    await secondContext.close()
  }
})
