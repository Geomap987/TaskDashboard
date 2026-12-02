import { expect, test, type Page } from '@playwright/test'

const ACCESS_CODE = 'family test access code'

async function signIn(page: Page) {
  await page.goto('/')
  const accessCode = page.getByLabel('Family access code')
  await expect(accessCode).toBeVisible()
  await accessCode.fill(ACCESS_CODE)
  await page.getByRole('button', { name: 'Open board' }).click()
  await expect(
    page.getByRole('heading', { name: 'One step at a time!' }),
  ).toBeVisible()
}

async function addTask(
  page: Page,
  title: string,
  details = '',
) {
  await page.getByRole('button', { name: 'Add task to To Do' }).click()
  await page.getByLabel('What needs doing?').fill(title)
  if (details) await page.getByLabel('Helpful details').fill(details)
  await page.getByRole('button', { name: 'Add task', exact: true }).click()
  await expect(page.getByText(title, { exact: true })).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await signIn(page)
})

test('loads one family board with four populated columns', async ({ page }) => {
  await expect(page.locator('.kanban-column')).toHaveCount(4)
  await expect(page.locator('.board-summary')).toHaveAttribute(
    'aria-label',
    '8 tasks in total',
  )
  await expect(page.getByText('Feed the cat')).toBeVisible()
  await expect(page.getByRole('button', { name: /Add task to/ })).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Add task to To Do' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rename To Do column' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rename Doing column' })).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Rename Check Together column' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rename Done column' })).toBeVisible()
})

test('validates and creates a persistent task', async ({ page }) => {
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
  await page.reload()
  await expect(toDo.getByText('Help make dinner')).toBeVisible()
})

test('edits an existing task', async ({ page }) => {
  await addTask(page, 'Task to edit', 'Original details.')
  await page.getByRole('button', { name: 'Edit Task to edit' }).click()
  await page.getByLabel('What needs doing?').fill('Edited family task')
  await page.getByLabel('Helpful details').fill('Updated details from the family.')
  await page.getByRole('button', { name: 'Save changes' }).click()

  await expect(page.getByText('Edited family task')).toBeVisible()
  await expect(page.getByText('Updated details from the family.')).toBeVisible()
  await expect(page.getByText('Task to edit', { exact: true })).toHaveCount(0)
})

test('cancels and confirms task deletion', async ({ page }) => {
  await addTask(page, 'Task to remove')
  await page.getByRole('button', { name: 'Delete Task to remove' }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.getByRole('button', { name: 'Keep task' }).click()
  await expect(page.getByText('Task to remove')).toBeVisible()

  await page.getByRole('button', { name: 'Delete Task to remove' }).click()
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete task', exact: true })
    .click()
  await expect(page.getByText('Task to remove')).toHaveCount(0)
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
  await expect(page.getByRole('button', { name: 'Rename Next Up column' })).toBeVisible()

  await page.getByRole('button', { name: 'Rename Next Up column' }).click()
  await page.getByRole('textbox', { name: 'Column name for Next Up' }).fill('To Do')
  await page.getByRole('button', { name: 'Save column name' }).click()
  await expect(page.getByRole('button', { name: 'Rename To Do column' })).toBeVisible()
})

test('moves a task with the Move task control', async ({ page }) => {
  await addTask(page, 'Move control task')
  await page.getByRole('button', { name: 'Move Move control task' }).click()
  const dialog = page.getByRole('dialog', { name: 'Move task' })
  await dialog.getByLabel('New column').selectOption('done')
  await dialog.getByRole('button', { name: 'Move task' }).click()

  const task = page
    .getByTestId('column-done')
    .getByRole('heading', { name: 'Move control task' })
    .locator('..')
  await expect(task).toHaveAttribute('data-column', 'Done')
})

test('moves a task between columns with drag and drop', async ({ page }) => {
  await addTask(page, 'Drag between columns')
  const source = page.getByRole('button', { name: 'Drag Drag between columns' })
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
  const task = page.getByText('Drag between columns', { exact: true }).locator('..')
  await expect(task).toHaveAttribute('data-column', 'Doing')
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
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.reload()
    await expect(
      page.getByRole('heading', { name: 'One step at a time!' }),
    ).toBeVisible()
  }

  expect(highlightColors.size).toBe(4)
})

test('keeps accepted changes after refresh', async ({ page }) => {
  await addTask(page, 'Persistent refresh task')
  await page.reload()
  await expect(page.getByText('Persistent refresh task')).toBeVisible()
})

test('shows a move immediately and rolls it back when the server refuses', async ({
  page,
}) => {
  await addTask(page, 'Optimistic move task')
  const done = page.getByTestId('column-done')
  const inDone = done.getByRole('heading', { name: 'Optimistic move task' })

  // Hold the server response so only the predicted board can be on screen.
  let release: (() => void) | undefined
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/tasks/*/move', async (route) => {
    await held
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred.' },
      }),
    })
  })

  await page.getByRole('button', { name: 'Move Optimistic move task' }).click()
  const dialog = page.getByRole('dialog', { name: 'Move task' })
  await dialog.getByLabel('New column').selectOption('done')
  await dialog.getByRole('button', { name: 'Move task' }).click()

  await expect(inDone).toBeVisible()
  release?.()

  await expect(page.locator('.board-notice.error')).toContainText(
    'An unexpected error occurred.',
  )
  await expect(inDone).toHaveCount(0)
  await expect(
    page.getByTestId('column-to-do').getByRole('heading', { name: 'Optimistic move task' }),
  ).toBeVisible()
})
