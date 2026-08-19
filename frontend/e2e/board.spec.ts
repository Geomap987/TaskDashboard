import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('loads one family board with four populated columns', async ({ page }) => {
  await expect(
    page.getByRole('heading', { name: 'One step at a time!' }),
  ).toBeVisible()
  await expect(page.locator('.kanban-column')).toHaveCount(4)
  await expect(page.locator('.board-summary')).toHaveAttribute(
    'aria-label',
    '8 tasks in total',
  )
  await expect(page.getByText('Feed the cat')).toBeVisible()
  await expect(page.getByRole('button', { name: /Add task to/ })).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'Rename To Do column' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rename Doing column' })).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Rename Check Together column' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rename Done column' })).toBeVisible()
})

test('validates and creates a task', async ({ page }) => {
  await page.getByRole('button', { name: 'Add task to To Do' }).click()
  await page.getByRole('button', { name: 'Add task', exact: true }).click()
  await expect(page.getByText('A title is required.')).toBeVisible()

  await page.getByLabel('What needs doing?').fill('Help make dinner')
  await page
    .getByLabel('Helpful details')
    .fill('Wash the vegetables and put them by the cutting board.')
  await page.getByRole('button', { name: 'Add task', exact: true }).click()

  const toDo = page.getByTestId('column-to-do')
  await expect(toDo.getByText('Help make dinner')).toBeVisible()
  await expect(
    toDo.getByText('Wash the vegetables and put them by the cutting board.'),
  ).toBeVisible()
  await expect(page.locator('.board-summary')).toHaveAttribute(
    'aria-label',
    '9 tasks in total',
  )
})

test('edits an existing task', async ({ page }) => {
  await page.getByRole('button', { name: 'Edit Feed the cat' }).click()
  await page.getByLabel('What needs doing?').fill('Feed and brush the cat')
  await page
    .getByLabel('Helpful details')
    .fill('Fill the bowls, then give the cat a gentle brush.')
  await page.getByRole('button', { name: 'Save changes' }).click()

  await expect(page.getByText('Feed and brush the cat')).toBeVisible()
  await expect(
    page.getByText('Fill the bowls, then give the cat a gentle brush.'),
  ).toBeVisible()
  await expect(page.getByText('Feed the cat', { exact: true })).toHaveCount(0)
})

test('cancels and confirms task deletion', async ({ page }) => {
  await page.getByRole('button', { name: 'Delete Put toys away' }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.getByRole('button', { name: 'Keep task' }).click()
  await expect(page.getByText('Put toys away')).toBeVisible()

  await page.getByRole('button', { name: 'Delete Put toys away' }).click()
  await page.getByRole('button', { name: 'Delete task' }).click()
  await expect(page.getByText('Put toys away')).toHaveCount(0)
  await expect(page.locator('.board-summary')).toHaveAttribute(
    'aria-label',
    '7 tasks in total',
  )
})

test('renames a column inline and rejects duplicate and empty names', async ({ page }) => {
  await page.getByRole('button', { name: 'Rename To Do column' }).click()
  const input = page.getByRole('textbox', { name: 'Column name for To Do' })

  await input.fill('Doing')
  await page.getByRole('button', { name: 'Save column name' }).click()
  await expect(page.getByText('Column names must be unique.')).toBeVisible()

  await input.fill('')
  await page.getByRole('button', { name: 'Save column name' }).click()
  await expect(page.getByText('Column name is required.')).toBeVisible()

  await input.fill('Next Up')
  await page.getByRole('button', { name: 'Save column name' }).click()
  await expect(
    page.getByRole('button', { name: 'Rename Next Up column' }),
  ).toBeVisible()
})

test('moves a task with the Move task control', async ({ page }) => {
  await page.getByRole('button', { name: 'Move Feed the cat' }).click()
  const dialog = page.getByRole('dialog', { name: 'Move task' })
  await dialog.getByLabel('New column').selectOption('done')
  await dialog.getByRole('button', { name: 'Move task' }).click()

  await expect(page.getByTestId('task-feed-cat')).toHaveAttribute(
    'data-column',
    'Done',
  )
})

test('moves a task between columns with drag and drop', async ({ page }) => {
  const source = page.getByRole('button', { name: 'Drag Set the table' })
  const target = page.getByTestId('column-doing').locator('.task-list')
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
    targetBox.y + targetBox.height - 20,
    { steps: 12 },
  )
  await page.mouse.up()
  await expect(page.getByTestId('task-set-table')).toHaveAttribute(
    'data-column',
    'Doing',
  )
})

test('highlights every drop column with its own accent color', async ({ page }) => {
  const targets = [
    ['to-do', 'task-set-table'],
    ['doing', 'task-water-plants'],
    ['check-together', 'task-school-bag'],
    ['done', 'task-toys-away'],
  ] as const
  const highlightColors = new Set<string>()

  for (const [columnId, targetTaskId] of targets) {
    await page.goto('/')

    const source = page.getByRole('button', { name: 'Drag Feed the cat' })
    const target = page.getByTestId(targetTaskId)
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

  expect(highlightColors.size).toBe(4)
})

test('frontend-only changes still reset after refresh', async ({ page }) => {
  await page.getByRole('button', { name: 'Add task to To Do' }).click()
  await page.getByLabel('What needs doing?').fill('Temporary task')
  await page.getByRole('button', { name: 'Add task', exact: true }).click()
  await expect(page.getByText('Temporary task')).toBeVisible()

  await page.reload()
  await expect(page.getByText('Temporary task')).toHaveCount(0)
  await expect(page.locator('.board-summary')).toHaveAttribute(
    'aria-label',
    '8 tasks in total',
  )
})
