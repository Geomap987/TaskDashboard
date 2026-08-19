import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('loads one board with five populated columns', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Product launch' })).toBeVisible()
  await expect(page.locator('.kanban-column')).toHaveCount(5)
  await expect(page.locator('.board-summary')).toHaveAttribute('aria-label', '9 cards in total')
  await expect(page.getByText('Research customer onboarding')).toBeVisible()
  await expect(page.getByRole('button', { name: /Add card to/ })).toHaveCount(5)
})

test('validates and creates a card', async ({ page }) => {
  await page.getByRole('button', { name: 'Add card to Backlog' }).click()
  await page.getByRole('button', { name: 'Create card' }).click()
  await expect(page.getByText('A title is required.')).toBeVisible()

  await page.getByLabel('Title').fill('Plan customer webinar')
  await page.getByLabel('Details').fill('Draft the agenda and confirm speakers.')
  await page.getByRole('button', { name: 'Create card' }).click()

  const backlog = page.getByTestId('column-backlog')
  await expect(backlog.getByText('Plan customer webinar')).toBeVisible()
  await expect(backlog.getByText('Draft the agenda and confirm speakers.')).toBeVisible()
  await expect(page.locator('.board-summary')).toHaveAttribute('aria-label', '10 cards in total')
})

test('edits an existing card', async ({ page }) => {
  await page.getByRole('button', { name: 'Edit Define launch metrics' }).click()
  await page.getByLabel('Title').fill('Define success metrics')
  await page.getByLabel('Details').fill('Confirm activation and retention goals.')
  await page.getByRole('button', { name: 'Save changes' }).click()

  await expect(page.getByText('Define success metrics')).toBeVisible()
  await expect(page.getByText('Confirm activation and retention goals.')).toBeVisible()
  await expect(page.getByText('Define launch metrics')).toHaveCount(0)
})

test('cancels and confirms card deletion', async ({ page }) => {
  await page.getByRole('button', { name: 'Delete Approve launch brief' }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.getByRole('button', { name: 'Keep card' }).click()
  await expect(page.getByText('Approve launch brief')).toBeVisible()

  await page.getByRole('button', { name: 'Delete Approve launch brief' }).click()
  await page.getByRole('button', { name: 'Delete card' }).click()
  await expect(page.getByText('Approve launch brief')).toHaveCount(0)
  await expect(page.locator('.board-summary')).toHaveAttribute('aria-label', '8 cards in total')
})

test('renames a column inline and rejects duplicate and empty names', async ({ page }) => {
  await page.getByRole('button', { name: 'Rename Backlog column' }).click()
  const input = page.getByRole('textbox', { name: 'Column name for Backlog' })

  await input.fill('Planned')
  await page.getByRole('button', { name: 'Save column name' }).click()
  await expect(page.getByText('Column names must be unique.')).toBeVisible()

  await input.fill('')
  await page.getByRole('button', { name: 'Save column name' }).click()
  await expect(page.getByText('Column name is required.')).toBeVisible()

  await input.fill('Ideas')
  await page.getByRole('button', { name: 'Save column name' }).click()
  await expect(page.getByRole('button', { name: 'Rename Ideas column' })).toBeVisible()
})

test('moves a card between columns with drag and drop', async ({ page }) => {
  const source = page.getByRole('button', { name: 'Move Research customer onboarding' })
  const target = page.getByTestId('column-in-progress').locator('.card-list')
  const sourceBox = await source.boundingBox()
  const targetBox = await target.boundingBox()
  if (!sourceBox || !targetBox) throw new Error('Drag targets must be visible')

  await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(sourceBox.x + sourceBox.width / 2 + 12, sourceBox.y + sourceBox.height / 2, { steps: 3 })
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height - 20, { steps: 12 })
  await page.mouse.up()
  await expect(page.getByTestId('card-card-research')).toHaveAttribute(
    'data-column',
    'In Progress',
  )
})

test('highlights every drop column with its own accent color', async ({ page }) => {
  const targets = [
    ['backlog', 'card-metrics'],
    ['planned', 'card-copy'],
    ['in-progress', 'card-checkout'],
    ['review', 'card-qa'],
    ['done', 'card-brief'],
  ] as const
  const highlightColors = new Set<string>()

  for (const [columnId, targetCardId] of targets) {
    await page.goto('/')

    const source = page.getByRole('button', { name: 'Move Research customer onboarding' })
    const target = page.getByTestId(`card-${targetCardId}`)
    const column = page.getByTestId(`column-${columnId}`)
    const sourceBox = await source.boundingBox()
    const targetBox = await target.boundingBox()
    if (!sourceBox || !targetBox) throw new Error('Drag targets must be visible')

    await page.mouse.move(
      sourceBox.x + sourceBox.width / 2,
      sourceBox.y + sourceBox.height / 2,
    )
    await page.mouse.down()
    await page.mouse.move(
      sourceBox.x + sourceBox.width / 2 + 12,
      sourceBox.y + sourceBox.height / 2,
      { steps: 3 },
    )
    await page.mouse.move(
      targetBox.x + targetBox.width / 2,
      targetBox.y + targetBox.height / 2,
      { steps: 12 },
    )

    await expect(column).toHaveClass(/\bis-over\b/)
    const accentColor = await column.locator('.column-accent').evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    )
    await expect(column).toHaveCSS('border-top-color', accentColor)
    highlightColors.add(accentColor)

    await page.mouse.up()
  }

  expect(highlightColors.size).toBe(5)
})

test('resets all changes after refresh', async ({ page }) => {
  await page.getByRole('button', { name: 'Add card to Backlog' }).click()
  await page.getByLabel('Title').fill('Temporary card')
  await page.getByRole('button', { name: 'Create card' }).click()
  await expect(page.getByText('Temporary card')).toBeVisible()

  await page.reload()
  await expect(page.getByText('Temporary card')).toHaveCount(0)
  await expect(page.locator('.board-summary')).toHaveAttribute('aria-label', '9 cards in total')
})
