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

async function addTask(page: Page, title: string) {
  await page.getByRole('button', { name: 'Add task to To Do' }).click()
  await page.getByLabel('What needs doing?').fill(title)
  await page.getByRole('button', { name: 'Add task', exact: true }).click()
  await expect(page.getByText(title, { exact: true })).toBeVisible()
}

test('updates another browser and catches up after reconnecting', async ({
  browser,
}) => {
  const firstContext = await browser.newContext()
  const secondContext = await browser.newContext()
  const firstPage = await firstContext.newPage()
  const secondPage = await secondContext.newPage()

  try {
    await signIn(firstPage)
    await signIn(secondPage)

    await addTask(firstPage, 'Live family task')
    await expect(
      secondPage.getByText('Live family task', { exact: true }),
    ).toBeVisible()

    await secondContext.setOffline(true)
    await addTask(firstPage, 'Task changed while offline')
    await secondContext.setOffline(false)
    await expect(
      secondPage.getByText('Task changed while offline', { exact: true }),
    ).toBeVisible({ timeout: 10_000 })
  } finally {
    await firstContext.close()
    await secondContext.close()
  }
})
