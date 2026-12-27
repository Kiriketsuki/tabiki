import { test, expect } from './fixtures'

test.describe('Trips world canvas', () => {
  test('loads tag metadata and composes continent and tag filters', async ({
    seededPage,
  }) => {
    await seededPage.goto('/')

    const journal = seededPage.getByRole('region', { name: 'Your trips' })
    await expect(journal.getByText('Japan 2026', { exact: true })).toBeVisible()
    await expect(
      journal.getByText('London 2025', { exact: true }),
    ).toBeVisible()
    await expect(
      journal.getByText('California 2027', { exact: true }),
    ).toBeVisible()
    await expect(journal.getByRole('button', { name: '#city' })).toBeVisible()
    await expect(
      journal.getByRole('button', { name: '#road-trip' }),
    ).toBeVisible()

    await journal.getByRole('button', { name: 'Asia', exact: true }).click()
    await expect(journal.getByText('Japan 2026', { exact: true })).toBeVisible()
    await expect(journal.getByText('London 2025', { exact: true })).toHaveCount(
      0,
    )
    await expect(
      journal.getByText('California 2027', { exact: true }),
    ).toHaveCount(0)

    await journal.getByRole('button', { name: '#city' }).click()
    await expect(
      journal.getByText('No trips match these filters.'),
    ).toBeVisible()

    await journal.getByRole('button', { name: 'Asia', exact: true }).click()
    await expect(
      journal.getByText('California 2027', { exact: true }),
    ).toBeVisible()
    await expect(journal.getByText('Japan 2026', { exact: true })).toHaveCount(
      0,
    )
  })

  test('maps persisted statuses and highlights a trip from its pin', async ({
    seededPage,
  }) => {
    await seededPage.goto('/')

    await expect(
      seededPage.getByRole('button', { name: 'Japan 2026 on the map' }),
    ).toHaveClass(/trips-pin--planning/)
    await expect(
      seededPage.getByRole('button', { name: 'London 2025 on the map' }),
    ).toHaveClass(/trips-pin--past/)
    await expect(
      seededPage.getByRole('button', { name: 'California 2027 on the map' }),
    ).toHaveClass(/trips-pin--upcoming/)

    await seededPage
      .getByRole('button', { name: 'Japan 2026 on the map' })
      .click()
    await expect(seededPage.locator('[data-trip-id="japan-2026"]')).toHaveClass(
      /field-journal__row--active/,
    )
  })
})
