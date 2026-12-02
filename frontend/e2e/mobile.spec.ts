import { expect, test } from '@playwright/test'

test('keeps family task workflows usable on a touch viewport', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Family access code').fill('family test access code')
  await page.getByRole('button', { name: 'Open board' }).tap()

  await expect(page.locator('.kanban-column')).toHaveCount(4)
  await expect(page.getByTestId('column-to-do')).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Edit Feed the cat' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Move Feed the cat' })).toBeVisible()

  await page.getByRole('button', { name: 'Add task to To Do' }).tap()
  await page.getByLabel('What needs doing?').fill('Pack a picnic snack')
  await page
    .getByLabel('Helpful details')
    .fill('Choose fruit, crackers, and a bottle of water.')
  await page.getByRole('button', { name: 'Add task', exact: true }).tap()

  await expect(
    page.getByTestId('column-to-do').getByText('Pack a picnic snack'),
  ).toBeVisible()
  await expect(page.locator('.board-scroller')).toHaveCSS('overflow-x', 'auto')
  await expect(page.getByRole('button', { name: 'Drag Pack a picnic snack' })).toHaveCSS(
    'touch-action',
    'none',
  )

  const addTaskBox = await page
    .getByRole('button', { name: 'Add task to To Do' })
    .boundingBox()
  const moveTaskBox = await page
    .getByRole('button', { name: 'Move Pack a picnic snack' })
    .boundingBox()
  expect(addTaskBox?.height).toBeGreaterThanOrEqual(44)
  expect(moveTaskBox?.height).toBeGreaterThanOrEqual(44)
})

test('fits the top bar and Devices dialog on a phone screen', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Family access code').fill('family test access code')
  await page.getByRole('button', { name: 'Open board' }).tap()
  await expect(page.locator('.kanban-column')).toHaveCount(4)

  const viewportWidth = page.viewportSize()!.width
  const noPageOverflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    )
  expect(await noPageOverflow()).toBe(true)

  const devices = page.getByRole('button', { name: 'Signed-in devices' })
  const signOut = page.getByRole('button', { name: 'Sign out', exact: true })
  for (const button of [devices, signOut]) {
    const box = await button.boundingBox()
    expect(box!.width).toBeGreaterThanOrEqual(44)
    expect(box!.height).toBeGreaterThanOrEqual(44)
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewportWidth)
  }

  await devices.tap()
  const dialog = page.getByRole('dialog', { name: 'Signed-in devices' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('This device')).toBeVisible()
  const dialogBox = await dialog.boundingBox()
  expect(dialogBox!.x).toBeGreaterThanOrEqual(0)
  expect(dialogBox!.x + dialogBox!.width).toBeLessThanOrEqual(viewportWidth)
  expect(await noPageOverflow()).toBe(true)

  const done = dialog.getByRole('button', { name: 'Done' })
  // The dialog scales in briefly, so wait for the final size.
  await expect
    .poll(async () => (await done.boundingBox())!.height)
    .toBeGreaterThanOrEqual(44)
  await done.tap()
  await expect(dialog).toBeHidden()
})
