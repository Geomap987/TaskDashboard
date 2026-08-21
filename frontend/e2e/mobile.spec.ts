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
