import { expect, test } from '@playwright/test'

test('rejects a wrong code, keeps a session across refresh, and signs out', async ({
  page,
}) => {
  await page.goto('/')
  const accessCode = page.getByLabel('Family access code')
  await expect(accessCode).toBeVisible()

  await accessCode.fill('incorrect family code')
  await page.getByRole('button', { name: 'Open board' }).click()
  await expect(page.getByText('Authentication failed.')).toBeVisible()

  await accessCode.fill('family test access code')
  await page.getByRole('button', { name: 'Open board' }).click()
  await expect(
    page.getByRole('heading', { name: 'One step at a time!' }),
  ).toBeVisible()

  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'One step at a time!' }),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Open the Family Board' })).toBeVisible()
  await expect(page.getByText('You have signed out of the family board.')).toBeVisible()
})
