/**
 * Browser test, regression: the administrator sets a service's booking rules in its form (slot
 * length, people per slot, first and last day open to booking). They are saved and shown again
 * when the form is reopened. The service's previous rules are put back at the end.
 *
 * Runs against the running stack, with the accounts written by `python scripts/e2e/scenario.py`:
 *   BASE_URL=http://localhost:3000 npx playwright test tests/booking-rules.spec.ts
 * In a container, PW_HOST_RULES maps localhost to the host (see citizen-booking.spec.ts).
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const accountsFile = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../.env.e2e-accounts.json');
const accounts = existsSync(accountsFile) ? JSON.parse(readFileSync(accountsFile, 'utf-8')) as Record<string, string> : {};
const rules = process.env.PW_HOST_RULES;

test.use({ launchOptions: rules ? { args: ['--host-resolver-rules=' + rules] } : {} });
test.skip(!accounts.adminB || !process.env.BASE_URL, 'needs the running stack (BASE_URL) and the e2e accounts');

const FIELDS = ['slotMinutes', 'placesPerSlot', 'bookingFromDays', 'bookingMaxDays'] as const;

async function openFirstService(page: Page) {
  await page.goto('/app/operations/services');
  await page.locator('article').getByRole('button', { name: 'Modifier' }).first().click();
  const dialog = page.locator('.overlay .confirm-modal');
  await expect(dialog.getByTestId('booking-rules')).toBeVisible();
  return dialog;
}

async function fill(page: Page, values: Record<(typeof FIELDS)[number], string>) {
  const dialog = page.locator('.overlay .confirm-modal');
  for (const name of FIELDS) await dialog.locator(`input[name=${name}]`).fill(values[name]);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog).toHaveCount(0, { timeout: 15_000 });
}

test('the administrator sets and finds again the booking rules of a service', async ({ page }) => {
  await page.goto('/access');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.locator('#username').fill(accounts.adminB);
  await page.locator('#password').fill(accounts.password);
  await page.locator('#kc-login').click();
  await expect(page).toHaveURL(/\/app\//, { timeout: 15_000 });

  let dialog = await openFirstService(page);
  const previous = Object.fromEntries(await Promise.all(FIELDS.map(async name =>
    [name, await dialog.locator(`input[name=${name}]`).inputValue()] as const))) as Record<(typeof FIELDS)[number], string>;

  // slots of 20 minutes, 3 people each, from tomorrow up to two weeks
  await fill(page, { slotMinutes: '20', placesPerSlot: '3', bookingFromDays: '1', bookingMaxDays: '14' });
  dialog = await openFirstService(page);
  await expect(dialog.locator('input[name=slotMinutes]')).toHaveValue('20');
  await expect(dialog.locator('input[name=placesPerSlot]')).toHaveValue('3');
  await expect(dialog.locator('input[name=bookingFromDays]')).toHaveValue('1');
  await expect(dialog.locator('input[name=bookingMaxDays]')).toHaveValue('14');

  // a window that ends before it starts is refused, with a message, and the form stays open
  await dialog.locator('input[name=bookingFromDays]').fill('5');
  await dialog.locator('input[name=bookingMaxDays]').fill('2');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog.getByText('Le premier jour de réservation doit précéder le dernier.')).toBeVisible();

  await fill(page, previous);
});
