import { expect, test } from '@playwright/test'

test('keeps the board and card workflows usable on a touch viewport', async ({ page }) => {
  await page.goto('/')

  await expect(page.locator('.kanban-column')).toHaveCount(5)
  await expect(page.getByTestId('column-backlog')).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Edit Research customer onboarding' })).toBeVisible()

  await page.getByRole('button', { name: 'Add card to Backlog' }).tap()
  await page.getByLabel('Title').fill('Mobile-ready task')
  await page.getByLabel('Details').fill('Created from a touch-sized viewport.')
  await page.getByRole('button', { name: 'Create card' }).tap()

  await expect(page.getByTestId('column-backlog').getByText('Mobile-ready task')).toBeVisible()
  await expect(page.locator('.board-scroller')).toHaveCSS('overflow-x', 'auto')
  await expect(page.getByRole('button', { name: 'Move Mobile-ready task' })).toHaveCSS(
    'touch-action',
    'none',
  )
})
